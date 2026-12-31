// The 23-bone skeleton of the KayKit "Rig_Medium" (CC0, Kay Lousberg), in its rest
// pose. Keeping its names and rest rotations lets our characters play every
// KayKit animation clip. Rows: [name, parent, local position, local rotation].
// Generated once from Knight.glb.

export const RIG_MEDIUM = [
  ["root",null,[0,0,0],[0,0,0,1]],
  ["hips","root",[0,0.405663,0],[0,0,0,1]],
  ["spine","hips",[0,0.191978,0],[0,0,0,1]],
  ["chest","spine",[0,0.374988,0],[0,0,0,1]],
  ["upperarm.l","chest",[0.212007,0.134132,0],[-0.514121,-0.485468,-0.485468,0.514122]],
  ["lowerarm.l","upperarm.l",[0,0.241897,0],[0,0,-0.055286,0.998471]],
  ["wrist.l","lowerarm.l",[0,0.260044,0],[0,0,0.026658,0.999645]],
  ["hand.l","wrist.l",[0,0.073826,0],[0,0,-0.000005,1]],
  ["handslot.l","hand.l",[0,0.096125,-0.0575],[0,0,-0.707107,0.707107]],
  ["upperarm.r","chest",[-0.212007,0.134132,0],[-0.514121,0.485468,0.485468,0.514122]],
  ["lowerarm.r","upperarm.r",[0,0.241897,0],[0,0,0.055286,0.998471]],
  ["wrist.r","lowerarm.r",[0,0.260044,0],[0,0,-0.026658,0.999645]],
  ["hand.r","wrist.r",[0,0.073826,0],[0,0,0.000005,1]],
  ["handslot.r","hand.r",[0,0.096125,-0.0575],[0,0,0.707107,0.707107]],
  ["head","chest",[0,0.268797,0],[0,0,0,1]],
  ["upperleg.r","hips",[-0.170945,0.113587,0],[0.999849,0,0,0.017373]],
  ["lowerleg.r","upperleg.r",[0,0.227077,0],[0.106225,0,0,0.994342]],
  ["foot.r","lowerleg.r",[0,0.149437,0],[-0.455239,0,0,0.890369]],
  ["toes.r","foot.r",[0,0.16565,0],[0,0.920355,-0.391084,0]],
  ["upperleg.l","hips",[0.170945,0.113587,0],[0.999849,0,0,0.017373]],
  ["lowerleg.l","upperleg.l",[0,0.227077,0],[0.106225,0,0,0.994342]],
  ["foot.l","lowerleg.l",[0,0.149437,0],[-0.455239,0,0,0.890369]],
  ["toes.l","foot.l",[0,0.16565,0],[0,0.920355,-0.391084,0]],
];
