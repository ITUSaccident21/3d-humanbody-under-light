import type { Shapes } from './shapes';
export function body(s: Shapes) {
  const skin = 0x94d8db;
  s.oval('head',skin,[0,.743,0],[.078,.117,.091]);
  s.oval('neck',skin,[0,.567,0],[.059,.091,.064]);
  s.oval('trunk',skin,[0,.32,0],[.194,.206,.111]);
  s.oval('trunk',skin,[0,.105,0],[.15,.18,.093]);
  s.oval('trunk',skin,[0,-.008,0],[.159,.114,.10]);
  for (const d of [-1,1]) {
    s.limb('arm',skin,[d*.16,.45,0],[d*.23,.17,0],.048);
    s.limb('forearm',skin,[d*.23,.17,0],[d*.258,-.065,.016],.037);
    s.oval('hand',skin,[d*.26,-.12,.02],[.035,.077,.023]);
    s.limb('thigh',skin,[d*.085,-.045,0],[d*.094,-.423,0],.073);
    s.limb('leg',skin,[d*.094,-.413,0],[d*.10,-.806,-.009],.049);
    s.oval('foot',skin,[d*.10,-.823,.041],[.049,.037,.104]);
  }
}
