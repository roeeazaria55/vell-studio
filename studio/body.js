'use strict';
const Body=(()=>{
  const min=150,max=200;
  const builds={Slim:.95,Regular:1,Athletic:1.025,Broad:1.065};
  function normalizeBuild(value,fallback){
    if(Object.hasOwn(builds,value))return value;
    if(typeof value==='number'){
      if(value<33)return 'Slim';
      if(value<63)return 'Regular';
      return value<83?'Athletic':'Broad';
    }
    return fallback;
  }
  function scale(state,character){
    return {
      height:1+(state.height-character.baseHeight)/character.baseHeight*.9,
      width:builds[state.build]/builds[character.baseBuild]
    };
  }
  return {min,max,builds:Object.keys(builds),normalizeBuild,scale};
})();
