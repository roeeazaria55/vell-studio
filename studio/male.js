'use strict';
globalThis.VellMalePack={
  looks:[
    ['Everyday Denim','everyday','denim',{
      tops:[['Heather crew-neck tee','Grey',32]],bottoms:[['Straight jeans','Washed indigo',92]],shoes:[['Low-top sneakers','Ivory',108]]
    }],
    ['Lounge Set','everyday','lounge',{
      tops:[['Half-zip sweatshirt','Oatmeal',78]],bottoms:[['Tapered joggers','Oatmeal',65]],shoes:[['Low-top sneakers','White',108]]
    }],
    ['Smart Casual','everyday','smart',{
      tops:[['Knit cardigan','Cream',112],['Cotton shirt','White',54]],bottoms:[['Pleated trousers','Grey',102]],shoes:[['Penny loafers','Brown',150]]
    }],
    ['Athletic','athletic','athletic',{
      tops:[['Performance tee','Cobalt',45]],bottoms:[['Running shorts','Graphite',48]],shoes:[['Running shoes','White',136]]
    }],
    ['Sleepwear','sleep','sleep',{
      tops:[['Piped pajama shirt','Slate blue',62]],bottoms:[['Piped pajama trousers','Slate blue',56]],shoes:[['House slippers','Grey',36]]
    }],
    ['Formal Suit','formal','formal',{
      tops:[['Tailored jacket','Black',260],['Dress shirt','White',72]],bottoms:[['Suit trousers','Black',160]],shoes:[['Oxford shoes','Black',175]],acc:[['Silk tie','Black',48]]
    }],
    ['Night Out','party','night',{
      tops:[['Knit polo','Wine',90]],bottoms:[['Tailored trousers','Charcoal',104]],shoes:[['Chelsea boots','Black',170]]
    }],
    ['Streetwear','street','street',{
      tops:[['Bomber jacket','Black',165],['Crew-neck tee','White',30]],bottoms:[['Cargo pants','Olive',96]],shoes:[['Skate sneakers','Black',110]]
    }]
  ],
  groups:[['tops','TOPS',58,25],['bottoms','BOTTOMS',43,62],['full','FULL BODY',60,38],['shoes','SHOES',43,95],['acc','ACCESSORIES',53,21]],
  face:{width:1360,height:2048,x:506,y:20,size:348},
  asset:(file,width)=>`studio/assets/male/${file}${width<=360?'-thumb':''}.webp`
};
