"""Reproduce the colour collision and two-background identifiability control."""
import json
import numpy as np
from PIL import Image
from pathlib import Path
files=['G2.png','newupper/raw.png','blindupper/raw.png','A.png']
modes=[Image.open(Path('dist')/p).mode for p in files]
assert modes==['RGB']*4
aligned=np.asarray(Image.open('dist/3/aligned.png'))
ref=np.asarray(Image.open('dist/D/alpha.png'))>0
occurrences=(aligned==[2,2,2]).all(2)
# Scalar linear-light example. Both latent pairs explain the identical first measurement.
alpha=np.array([1.,.5]);foreground=np.array([2.,4.]);black=alpha*foreground
white=black+(1-alpha)*255
recovered=1-(white-black)/255
assert black[0]==black[1] and np.array_equal(recovered,alpha)
# The second exposure of an independently generated item can use a different opacity.
different=1-(white[::-1]-black)/255
assert np.any(different!=alpha)
result=dict(raw_modes=modes,rgb_222_inside_reference=int((occurrences&ref).sum()),rgb_222_outside_reference=int((occurrences&~ref).sum()),black=black.tolist(),white=white.tolist(),recovered_same_scene=recovered.tolist(),wrong_if_foregrounds_swapped=different.tolist())
Path('alpha.json').write_text(json.dumps(result,indent=2))
