// Assembles all world layers into one group.
import * as THREE from './vendor/three.module.js';
import { buildTerrain, buildWater, buildRoads, buildBridges, buildFields } from './world-terrain.js';
import { buildBuildings, buildLandmarks } from './world-buildings.js';
import { buildVegetation, buildProps, buildLabels } from './world-nature.js';

export function buildWorldGroup(world, opts = {}) {
  const group = new THREE.Group(); group.name = 'delta-world';
  const track = { waterMats: [], boats: [] };
  buildTerrain(group, world);
  buildWater(group, world, track);
  buildRoads(group, world);
  buildFields(group, world);
  buildBridges(group, world);
  buildBuildings(group, world);
  buildLandmarks(group, world);
  buildVegetation(group, world);
  buildProps(group, world, track);
  const labels = opts.labels === false ? null : buildLabels(group, world);
  const flag = world.__flag;
  let timeAcc = 0;
  return {
    group, labels, track,
    tickAmbient(time, dt) {
      timeAcc += dt;
      for (const m of track.waterMats) if (m.map) m.map.offset.x = (time * 0.018) % 1;
      for (const b of track.boats) {
        b.obj.position.y = b.baseY + Math.sin(time * 1.35 + b.phase) * 0.055;
        b.obj.rotation.z = Math.sin(time * 1.05 + b.phase) * 0.035;
        b.obj.rotation.x = Math.sin(time * 0.85 + b.phase * 1.7) * 0.022;
      }
      if (flag) flag.rotation.y = 0.25 + Math.sin(time * 2.1) * 0.16;
      if (labels) labels.tick(time);
    },
    dispose() { /* geometry is released by GC after the group is detached */ },
  };
}
