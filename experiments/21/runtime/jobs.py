"""VELL 21 durable local job engine, no paid provider implementation.
SQLite + immutable content-addressed files. One compiler process per state root.
"""
import hashlib, json, os, sqlite3, time, uuid, fcntl, io, shutil
from pathlib import Path
from contextlib import contextmanager
from PIL import Image
IMG_MAX=20_000_000
KINDS={'tee','pants','shorts','zip-hoodie','open-jacket'}
def sha(b):return hashlib.sha256(b).hexdigest()
def decoded(b,raw=False):
    if not 100<=len(b)<=IMG_MAX:raise ValueError('image-size')
    with Image.open(io.BytesIO(b)) as im:
        if im.format not in ('JPEG','PNG','WEBP') or max(im.size)>6000 or min(im.size)<80 or im.width*im.height>24_000_000:raise ValueError('image-format-or-dimensions')
        if raw and im.size!=(704,1536):raise ValueError('raw-grid')
        if getattr(im,'n_frames',1)!=1:raise ValueError('animated')
        im.verify()
    with Image.open(io.BytesIO(b)) as im:im.load()
    return sha(b)
class Jobs:
    def __init__(self,root):
        self.root=Path(root).resolve();self.root.mkdir(parents=True,exist_ok=True)
        self.db=sqlite3.connect(self.root/'jobs.sqlite',timeout=30,isolation_level=None)
        self.db.row_factory=sqlite3.Row
        self.db.executescript("""PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,source TEXT NOT NULL,kind TEXT NOT NULL,bg TEXT NOT NULL,state TEXT NOT NULL,raw TEXT,request_hash TEXT,cap_microusd INTEGER,dispatch_token TEXT,artifact TEXT,error TEXT,created REAL,updated REAL,UNIQUE(source,kind,bg));
        CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT,old TEXT,new TEXT,at REAL,detail TEXT);
        CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY,request_hash TEXT,cap_microusd INTEGER,approved_at REAL);
        """)
    @contextmanager
    def tx(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:yield;self.db.execute('COMMIT')
        except BaseException:self.db.execute('ROLLBACK');raise
    def get(self,i):
        row=self.db.execute('SELECT * FROM jobs WHERE id=?',(i,)).fetchone()
        if not row:raise KeyError(i)
        return dict(row)
    def move(self,i,old,new,detail='',**fields):
        fields={'state':new,'updated':time.time(),**fields}
        if not set(fields)<= {'state','updated','raw','request_hash','cap_microusd','dispatch_token','artifact','error'}:raise ValueError('invalid update')
        with self.tx():
            n=self.db.execute('UPDATE jobs SET '+','.join(k+'=?' for k in fields)+' WHERE id=? AND state=?',(*fields.values(),i,old)).rowcount
            if n:self.db.execute('INSERT INTO events(id,old,new,at,detail) VALUES(?,?,?,?,?)',(i,old,new,time.time(),detail))
        return bool(n)
    def put(self,b):
        h=sha(b);d=self.root/'objects';d.mkdir(exist_ok=True);p=d/h
        if not p.exists():
            tmp=d/(h+'.'+uuid.uuid4().hex)
            with tmp.open('wb') as f:f.write(b);f.flush();os.fsync(f.fileno())
            try:os.link(tmp,p)
            except FileExistsError:pass
            finally:tmp.unlink()
            fd=os.open(d,os.O_DIRECTORY);os.fsync(fd);os.close(fd)
        if sha(p.read_bytes())!=h:raise ValueError('object-corrupt')
        return h
    def object(self,h):
        p=self.root/'objects'/h
        if sha(p.read_bytes())!=h:raise ValueError('object-corrupt')
        return p
    def stage(self,b,kind,bg='gray'):
        if kind not in KINDS or bg not in ('gray','black'):raise ValueError('category')
        h=decoded(b);self.put(b);i=sha((h+':'+kind+':'+bg).encode())
        with self.tx():
            n=self.db.execute('INSERT OR IGNORE INTO jobs(id,source,kind,bg,state,created,updated) VALUES(?,?,?,?,?,?,?)',(i,h,kind,bg,'Uploaded',time.time(),time.time())).rowcount
            if n:self.db.execute('INSERT INTO events(id,old,new,at,detail) VALUES(?,?,?,?,?)',(i,'','Uploaded',time.time(),'decoded'))
        self.move(i,'Uploaded','Awaiting Confirmation')
        return i
    def replay(self,i,raw):
        # trusted archive import only; never authorizes or sends an AI request.
        h=decoded(raw,True);self.put(raw)
        if not self.move(i,'Awaiting Confirmation','Raw Saved','historical replay; zero generation',raw=h):
            if self.get(i)['raw']!=h:raise ValueError('raw-conflict')
        return self.get(i)
    def approve_exact(self,i,request,cap):
        # Only used by tests/preflight. No provider dispatch enabled in release.
        if not isinstance(cap,int) or cap<0:raise ValueError('cap')
        h=self.put(request);self.move(i,'Awaiting Confirmation','Approved','exact request/cap',request_hash=h,cap_microusd=cap)
    def reserve_test_only(self,i):
        return self.move(i,'Approved','Processing','test reservation; no provider',dispatch_token=uuid.uuid4().hex)
    def cancel(self,i):
        for old in ('Uploaded','Awaiting Confirmation','Approved'):
            if self.move(i,old,'Cancelled'):return True
        return False
    def recover(self):
        # Dispatch uncertainty is terminal-for-retry. Compiling is entirely local.
        for r in self.db.execute("SELECT id,state FROM jobs WHERE state IN ('Processing','Compiling')").fetchall():
            self.move(r['id'],r['state'],'Failed' if r['state']=='Processing' else 'Raw Saved','restart recovery',error='dispatch-uncertain' if r['state']=='Processing' else None)
    def compile(self,i,compiler):
        r=self.get(i)
        if not self.move(i,'Raw Saved','Compiling'):return self.get(i)
        work=self.root/'candidates'/i;work.parent.mkdir(exist_ok=True)
        if work.exists():shutil.rmtree(work) # only uncommitted candidate, never immutable source/raw
        try:
            report=compiler(self.object(r['source']),self.object(r['raw']),r['kind'],r['bg'],work,r['source'],r['raw'])
            if report.get('state')!='visual_review':
                self.move(i,'Compiling','Failed',json.dumps(report.get('issues',[])),error=';'.join(report.get('issues',[])) or report.get('state','unknown'))
            else:
                artifact=self.put((work/'universal-result.json').read_bytes())
                self.move(i,'Compiling','Quality Review','technical gates passed; visual review required',artifact=artifact,error=None)
        except Exception as e:self.move(i,'Compiling','Failed',type(e).__name__,error=type(e).__name__+': '+str(e)[:250])
        return self.get(i)
    def retry_local(self,i):
        r=self.get(i)
        return bool(r['raw'] and self.move(i,'Failed','Raw Saved','local retry only',error=None))
    @contextmanager
    def worker_lock(self):
        with (self.root/'worker.lock').open('a') as f:
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
            yield
