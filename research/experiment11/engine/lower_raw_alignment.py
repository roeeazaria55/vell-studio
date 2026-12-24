"""Lower path alternative: segment in the provider raster with the historical
crop gate, then transport independent masks by the same validated global
similarity. Never accept a mask that touches the historical extraction bound.
No tailored conditions by product. No generated shoe pixels beyond the raw
mask. All source colors sampled from aligned RGB (one interpolation).
"""
from pathlib import Path
import cv2 as cv,numpy as np
from PIL import Image
from lower_compiler import compile_item
def process(d,source,raw,aligned,M,prot):
 p=d/'lower'
 back=cv.warpAffine(prot.astype('uint8'),cv.invertAffineTransform(M),(691,1536),flags=cv.INTER_NEAREST)
 # Constrain inference before selecting the foreground. Dilation covers subpixel roundoff.
 back=cv.dilate(back,np.ones((3,3),np.uint8))>0
 g0,q=compile_item('lower',str(source),str(raw),str(p),extra_protected=back)
 rawg=np.array(Image.open(p/'alpha.png'))>127
 rawhide=np.array(Image.open(p/'occlusion.png'))>127
 g=cv.warpAffine(rawg.astype('uint8'),M,(691,1536),flags=cv.INTER_NEAREST)>0
 hide=cv.warpAffine(rawhide.astype('uint8'),M,(691,1536),flags=cv.INTER_NEAREST)>0
 # Do not silently cut collisions. Any contact with truly protected regions
 # is a rejection; preserve the diagnostic as-is for local inspection.
 q['transportedMask']=True
 q['rawArea']=int(rawg.sum());q['alignedArea']=int(g.sum())
 q['protectedCollision']=int((g&prot).sum()+(hide&prot).sum())
 q['supportAreaRatio']=float(g.sum()/max(1,rawg.sum()))
 if q['protectedCollision']:q['issues'].append('protected-pixel-contamination')
 if abs(q['supportAreaRatio']-M[0,0]**2)>.02:q['issues'].append('transport-support-loss')
 old=np.dstack((aligned*g[:,:,None],g.astype('uint8')*255))
 return g,q,old,hide.astype('uint8')*255,p
