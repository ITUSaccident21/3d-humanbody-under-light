import type { Shapes } from './shapes';
export function skeleton(s: Shapes) {
  const bone = 0xe5d6b4;
  s.oval('skull',bone,[0,.749,-.003],[.070,.099,.081]);
  for (const [term,count,top,step,r] of [
    ['cervical',7,.63,.019,.018], ['thoracic',12,.49,.026,.022], ['lumbar',5,.17,.031,.029]
  ] as const) {
    for(let i=0;i<count;i++) s.oval(term,bone,[0,top-step*i,-.047],[r,step*.47,r*.85]);
  }
  s.oval('sternum',bone,[0,.341,.091],[.014,.094,.008]);
  for(const d of [-1,1]) {
    for(let i=0;i<12;i++) {
      const y=.463-i*.018;
      const w=.106+.055*Math.sin(i*Math.PI/14);
      s.tube('rib',bone,.0045,[[d*.013,y,-.047],[d*w*.8,y,-.066],[d*w,y-.018,.004],
        [d*w*.7,y-.04,.068],[d*(i<7?.011:.055+(i-7)*.011),y-.031,.082]]);
    }
    s.oval('hip',bone,[d*.071,.005,-.011],[.057,.068,.043]).rotation.z=-d*.32;
    s.limb('humerus',bone,[d*.169,.442,0],[d*.229,.174,0],.017);
    s.limb('radius',bone,[d*.244,.166,0],[d*.269,-.069,.016],.009);
    s.limb('ulna',bone,[d*.22,.166,0],[d*.247,-.069,.016],.01);
    s.limb('femur',bone,[d*.083,-.052,0],[d*.096,-.416,.002],.022);
    s.limb('tibia',bone,[d*.09,-.431,.002],[d*.092,-.809,0],.017);
    s.limb('fibula',bone,[d*.12,-.434,-.004],[d*.117,-.808,-.008],.009);
  }
}
