"""Compare local fitting variants using pre-existing garment cutouts in Chromium."""
import argparse
import base64
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--contours", type=Path, help="JSON object keyed by cutout filename with five normalized collar points.")
parser.add_argument("assets", nargs="+", help="Use top=/path/to/cutout.png or bottom=/path/to/cutout.png")
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
args.output.mkdir(exist_ok=True, parents=True)
types = {".html": "text/html", ".js": "application/javascript", ".css": "text/css",
         ".png": "image/png", ".webp": "image/webp"}
assets = [asset.split("=", 1) for asset in args.assets]
if any(len(asset) != 2 or asset[0] not in {"top", "bottom"} for asset in assets):
    parser.error("Each cutout requires a top= or bottom= prefix.")
contours=json.loads(args.contours.read_text()) if args.contours else {}
report = []

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None)
    page = browser.new_page()

    def route(request):
        url = urlsplit(request.request.url)
        if url.netloc != "fit.test":
            return request.abort()
        if url.path.startswith("/assets/"):
            file = Path(assets[int(url.path.split("/")[-1])][1])
        elif url.path == "/quality-lab":
            html = (root / "quality-lab.html").read_text()
            html = html.replace('<html lang="en">', '<html lang="en" data-lab="local">')
            return request.fulfill(body=html, content_type="text/html")
        elif url.path.startswith("/studio/"):
            file = root / url.path.lstrip("/")
        else:
            return request.fulfill(status=404)
        if not file.is_file():
            return request.fulfill(status=404)
        return request.fulfill(path=str(file), content_type=types[file.suffix.lower()])

    page.route("**/*", route)
    page.goto("https://fit.test/quality-lab")
    for index, (kind, file) in enumerate(assets):
        result = page.evaluate("""async ({index,kind,contour})=>{
          const photo=await(await fetch('/assets/'+index)).blob();
          const results={};
          for(const variant of ['existing','experimental','refined']){
            let stage='fit';
            const started=performance.now();
            try {
              const experimental=variant!=='existing';
              const layer=await (kind==='top'?GarmentCompiler.fitFabric(photo,'tee',{crewNeckContour:experimental&&contour?contour:undefined,edgeRefinement:variant==='refined'&&Boolean(contour)}):
                GarmentCompiler.fitTrousers(photo,{stance:experimental}));
              const fitMs=performance.now()-started;
              const layerData=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(layer.blob)});
              stage='composition';
              const renders={};
              const reference=await originalFace();
              const presets=kind==='top'?Object.keys(GarmentCompiler.bottoms):['denim'];
              for(const preset of presets){
                const start=performance.now();
                const frame=await GarmentCompiler.compose(kind==='top'?layer:null,preset,kind==='bottom'?layer:undefined);
                const measurement=await inspectRender(frame,reference);
                const image=await new Promise(resolve=>{
                  const reader=new FileReader();
                  reader.onload=()=>resolve(reader.result.split(',')[1]);
                  reader.readAsDataURL(frame);
                });
                renders[preset]={measurement,framePass:passedFrameCheck(measurement),ms:performance.now()-start,image};
              }
              results[variant]={fitMs,registration:layer.registration,anchors:layer.anchors,layerData,renders};
            }catch(error){
              results[variant]={stage,code:error.fitCode||null,error:error.message,ms:performance.now()-started};
            }
          }
          return results;
        }""", {"index": index, "kind": kind, "contour": contours.get(Path(file).name)})
        for variant, row in result.items():
            if 'layerData' in row:
                (args.output / f"{index}-{variant}-layer.png").write_bytes(base64.b64decode(row.pop('layerData')))
            for preset, frame in row.get("renders", {}).items():
                output = f"{index}-{variant}-{preset}.png"
                (args.output / output).write_bytes(base64.b64decode(frame.pop("image")))
                frame["path"] = output
        report.append({"kind": kind, "asset": Path(file).name, **result})
    browser.close()

(args.output / "fitting-results.json").write_text(json.dumps(report, indent=2) + "\n")
for row in report:
    print(row["asset"], [(variant, row[variant].get("code") or row[variant].get("stage") or "composed")
                         for variant in ("existing", "experimental", "refined")])
