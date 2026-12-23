"""Inventory identities across the four private archives without copying images."""
import hashlib,io,json,sys,zipfile
from pathlib import Path
from PIL import Image
data={}
for filename in sys.argv[1:]:
    with zipfile.ZipFile(filename) as archive:
        result={}
        for name in archive.namelist():
            if name.startswith(('dist/','public/')) and name.lower().endswith(('.png','.jpg','.webp','.jpeg')):
                raw=archive.read(name)
                with Image.open(io.BytesIO(raw)) as im:
                    result[name]={'sha256':hashlib.sha256(raw).hexdigest(),'size':im.size,'mode':im.mode}
        data[Path(filename).name]=result
Path('inventory.json').write_text(json.dumps(data,indent=2))
