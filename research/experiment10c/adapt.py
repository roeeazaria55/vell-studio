from pathlib import Path
# Same automated color-distance logic on each source, independently of shirt IDs.
bgcode="""def bginfo(a):
 lateral=np.concatenate((a[100:1400,:70].reshape(-1,3),a[100:1400,-70:].reshape(-1,3)))
 center=np.median(lateral,axis=0)
 spread=np.abs(lateral.astype(float)-center).max(1)
 threshold=float(np.clip(np.percentile(spread,99)+3,7,25))
 dist=np.abs(a.astype(float)-center).max(2)
 close=dist<=threshold
 lab,n=__import__('scipy').ndimage.label(close)
 border=np.unique(np.concatenate((lab[:,0],lab[:,-1],lab[0],lab[-1])))
 bg=(lab>0)&np.isin(lab,border)
 return bg,dist,threshold,center
"""
for folder in ['black','gray']:
 root=Path(folder)
 code=(root/'auto09b_frozen.py').read_text()
 code=code.replace('clock=time.perf_counter','clock=time.perf_counter\n'+bgcode,1)
 code=code.replace("return c.warpAffine(raw,M,tuple(rig['grid'])),dict(","return c.warpAffine(raw,M,tuple(rig['grid']),borderValue=tuple(float(t) for t in bginfo(raw)[3])),dict(")
 code=code.replace("_,lab=c.connectedComponents((v<=np.percentile(v[:,:100],99)+1).astype('uint8'))\n bg=(lab>0)&(np.bincount(lab.ravel())[lab]>350)","bg,bgdist,bgtol,bgcenter=bginfo(a)")
 code=code.replace('(v<9)&grow(bg,7)','(bgdist<=bgtol+2)&grow(bg,7)').replace('(v<10))','(bgdist<=bgtol+3))')
 assert 'bgtol' in code and 'connectedComponents((v<=' not in code
 (root/'auto09b_adaptive.py').write_text(code)
 code=(root/'automatic_r5_frozen.py').read_text()
 start=code.index('def background(a):');end=code.index('def skin_rule(a):',start)
 code=code[:start]+bgcode+'def background(a):return bginfo(a)[0]\n'+code[end:]
 code=code.replace("_,lab=cv.connectedComponents((v<=np.percentile(v[:,:100],99)+1).astype('uint8'))\n bg=(lab>0)&(np.bincount(lab.ravel())[lab]>350)","bg,bgdist,bgtol,bgcenter=bginfo(a)")
 code=code.replace("banks,strength=cuff_banks(g0,skin)","banks,strength=cuff_banks(g0,skin)\n # Do not fill a demonstrably contrasting background with copied pixels.\n bg,bgdist,bgtol,bgcenter=bginfo(a)\n core=(r<75)&(y>450)&(y<676)&g0\n well_separated=bool(core.any() and np.median(bgdist[core])>max(35,3*bgtol))\n if well_separated:\n  banks&=~bg;contour&=~bg;geom&=~bg")
 code=code.replace("(a.max(2)<=7)","(bgdist<=bgtol)")
 code=code.replace("new_ambiguous=int(((g&~g0)&(bgdist<=bgtol)).sum())","new_ambiguous=int(((g&~g0)&(bgdist<=bgtol)).sum())")
 code=code.replace("'darkAdded':new_ambiguous","'backgroundLikeAdded':new_ambiguous")
 (root/'automatic_r5_adaptive.py').write_text(code)
