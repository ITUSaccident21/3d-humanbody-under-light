import type { Shapes } from './shapes';
export function organs(s: Shapes) {
  s.tube('esophagus',0xce9390,.010,[[0,.61,-.015],[0,.54,-.015],[0,.38,-.024],[.02,.23,-.025]]);
  s.tube('trachea',0xdcb6a1,.012,[[0,.60,.012],[0,.54,.012],[0,.45,.005],[0,.408,0]]);
  for(let i=0;i<16;i++) {
    const y=.585-i*.009;
    const z=.012*Math.min(1,(y-.408)/.132);
    s.tube('trachea',0xf4d9c1,.0018,Array.from({length:15},(_,j)=>{
      const a=-2.55+j*5.1/14;
      return [.012*Math.sin(a),y,z+.012*Math.cos(a)];
    }));
  }
  s.oval('larynx',0xe2bc96,[0,.607,.012],[.020,.029,.020]);
  s.oval('thyroid',0xcf7162,[0,.536,.030],[.021,.006,.006]);
  for(const d of [-1,1]) {
    s.oval('thyroid',0xcf7162,[d*.021,.547,.016],[.011,.029,.013]).rotation.z=-d*.16;
    for(const y of [.532,.562]) s.oval('parathyroid',0xe6bd59,[d*.022,y,.003],[.003,.004,.002]);
    s.oval('lungs',0xdd979a,[d*.085,.339,-.002],[.064,.125,.07]).rotation.z=-d*.14;
  }
  s.oval('heart',0xb65556,[.031,.314,.048],[.047,.062,.042]).rotation.z=-.4;
  s.oval('liver',0x994f43,[-.047,.183,.017],[.084,.049,.063]).rotation.z=.15;
  s.oval('stomach',0xe9a38b,[.055,.16,.03],[.044,.052,.035]).rotation.z=-.45;
}
