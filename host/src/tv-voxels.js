// A QR module is one cube. The face-on code uses exact square cells and a
// four-module quiet zone. The crow used for AR is a different, fixed element.
function tvVoxels(canvas, { size, bits }) {
  const ctx = canvas.getContext('2d');
  const unit = 20;
  canvas.width = canvas.height = (size + 8) * unit;
  const middle = canvas.width / 2;
  const source = [], goal = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') source.push([i % size - (size - 1) / 2, Math.floor(i / size) - (size - 1) / 2]);
  }
  // Half of the horned mask. Depth ridges lift the brow and cheekbones.
  const mask = [
    '              *',
    '    *         +',
    '  #       +++++',
    '  #     ++     ',
    ' #o   ++      #',
    ' #o  +    ####@',
    ' #@o+   ##@@@@@',
    ' #@@o  #@@@@@@@',
    '  #@@##@@@@@@@@',
    '  o#@@@####@@@@',
    ' + o###@@@@@@##',
    ' +   oo#@@@@@@@',
    ' +    #oo#@@@@@',
    ' +    #   oo#@@',
    '*+   ##  !!  o@',
    ' +   o#  !!!  #',
    ' +   o#o     oo',
    ' +    #@#ooo@@ ',
    '  +    oo###@  ',
    '   +     o#@@@@',
    '    +    o#@ @ ',
    '     +    #@ @ ',
    '      ++  #  # ',
    '    *   ++     ',
    '          +++++',
    '              +',
    '              *'
  ];
  const colors = { '@':'#ffe5af', '#':'#db9c5c', o:'#91402a', '!':'#ff3816', '+':'#c8391e', '*':'#fff3bb' };
  mask.forEach((row,y) => [...row].forEach((pixel,x) => {
    if (!colors[pixel]) return;
    const z = ({'@':2,'#':1,'+':-2,'*':-1})[pixel] || 0;
    goal.push([x-14, y-13, z, colors[pixel]]);
    if (x !== 14) goal.push([14-x, y-13, z, colors[pixel]]);
  }));
  // Match the two silhouettes in reading order. Surplus modules shrink into
  // the mask, extra mask voxels split off from the nearest module.
  const n = Math.max(source.length, goal.length);
  const cubes = Array.from({length:n}, (_,i) => ({
    start:source[Math.floor(i * source.length/n)], target:goal[Math.floor(i * goal.length/n)],
    extraStart:Math.floor(i*source.length/n) === Math.floor((i-1)*source.length/n),
    extraEnd:Math.floor(i*goal.length/n) === Math.floor((i-1)*goal.length/n)
  }));
  const dark = '#130e12';
  function code() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = dark;
    for (const [x,y] of source) ctx.fillRect(middle+(x-.5)*unit,middle+(y-.5)*unit,unit,unit);
    canvas.dataset.scene = 'code';
  }
  function draw(t) {
    const p = t*t*(3-2*t);
    const wave = Math.sin(p*Math.PI);
    const yaw = (Math.PI*2-.15)*p, pitch = -.12*p+.42*wave;
    const c = Math.cos(yaw), s = Math.sin(yaw), d = Math.cos(pitch), h = Math.sin(pitch);
    const scale = unit*(1-p) + (canvas.width/33)*p;
    const cell = scale * (1-.22*wave);
    // Orthographic projection. Each face uses the same three rotated axes.
    const axes = [[c,s*h,-s*d], [0,d,h], [s,-c*h,c*d]];
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = 'rgba(255,255,255,' + Math.max(0,1-p*6) + ')';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    const layer = [];
    for (const cube of cubes) {
      const [x,y] = cube.start, [a,b,z,color] = cube.target;
      const X = x*(1-p)+a*p, Y = y*(1-p)+b*p;
      const Z = z*p + 3.6*wave*Math.sin(x*1.1+y*.4);
      const r = cell*.48*(cube.extraStart ? p : cube.extraEnd ? 1-p : 1);
      if (r < .1) continue;
      const u = X*c + Z*s, v = Z*c-X*s;
      layer.push({ x:middle+cell*u, y:middle+cell*(Y*d-v*h), z:Y*h+v*d, r,
        ink: p < .12 ? dark : color });
    }
    layer.sort((a,b)=>a.z-b.z);
    for (const cube of layer) {
      for (let i=0;i<3;i++) {
        const axis = axes[i], A = axes[(i+1)%3], B = axes[(i+2)%3];
        const r = cube.r, face = axis[2]>0 ? r : -r;
        const x = cube.x+axis[0]*face, y = cube.y+axis[1]*face;
        ctx.fillStyle = i === 2 ? cube.ink : i === 1 ? '#f2b56e' : '#79321f';
        ctx.beginPath();
        ctx.moveTo(x+r*(A[0]+B[0]),y+r*(A[1]+B[1]));
        ctx.lineTo(x+r*(A[0]-B[0]),y+r*(A[1]-B[1]));
        ctx.lineTo(x-r*(A[0]+B[0]),y-r*(A[1]+B[1]));
        ctx.lineTo(x+r*(B[0]-A[0]),y+r*(B[1]-A[1]));
        ctx.fill();
      }
    }
    canvas.dataset.scene = t === 1 ? 'emblem' : 'turning';
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, progress = 0, last = 0;
  function tick(now) {
    progress = reduce.matches ? 1 : Math.min(1, progress + (last ? Math.min(80,now-last)/2200 : 0));
    last = now;
    draw(progress);
    frame = progress < 1 ? requestAnimationFrame(tick) : null;
  }
  code();
  return function display(morph, paused, lateJoin) {
    if (!morph || paused || lateJoin) {
      cancelAnimationFrame(frame);
      frame = null;
      last = 0;
      if (!morph) progress = 0;
      if ((!morph || lateJoin) && canvas.dataset.scene !== 'code') code();
    } else if (progress === 1) {
      if (canvas.dataset.scene !== 'emblem') draw(1);
    } else if (!frame) frame = requestAnimationFrame(tick);
  };
}
