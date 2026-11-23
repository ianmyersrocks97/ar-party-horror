// Ported from splat-room-edit/scripts/recolor.py; preserves relative luminance.
export function recolorPly(buffer, hex, basis) {
  if (!/^#[0-9a-f]{6}$/i.test(hex) || !basis?.shDC) throw new Error('Invalid object color.');
  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 65536)));
  const marker = /end_header\r?\n/.exec(text);
  if (!marker || !text.includes('format binary_little_endian 1.0')) throw new Error('Unsupported Gaussian file.');
  const header = text.slice(0, marker.index).replace(/\r/g, '');
  const count = Number(header.match(/element vertex (\d+)/)?.[1]);
  const fields = [...header.matchAll(/^property (\w+) (\w+)$/gm)].map(m => ({type:m[1],name:m[2]}));
  if (!count || fields.some(f => !['float','float32'].includes(f.type))) throw new Error('Unsupported Gaussian attributes.');
  const offset = marker.index + marker[0].length, stride = fields.length * 4;
  if (offset + count * stride !== bytes.length) throw new Error('Gaussian file length is invalid.');
  const dc = [0,1,2].map(i => fields.findIndex(f => f.name === 'f_dc_' + i) * 4);
  if (dc.some(i => i < 0)) throw new Error('Gaussian colors are missing.');
  const rest = fields.flatMap((f,i) => f.name.startsWith('f_rest_') ? [i*4] : []);
  const output = buffer.slice(0), data = new DataView(output);
  const target = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255);
  const luminance = new Float32Array(count);
  for (let i=0;i<count;i++) {
    const start=offset+i*stride;
    luminance[i] = dc.reduce((sum,field,k) => sum + Math.max(0,Math.min(4,0.5+basis.shDC*data.getFloat32(start+field,true)))*basis.luminance[k],0);
  }
  const sorted=Float32Array.from(luminance).sort();
  const median=Math.max(1e-4,(sorted[Math.floor((count-1)/2)]+sorted[Math.floor(count/2)])/2);
  for (let i=0;i<count;i++) {
    const start=offset+i*stride, relative=Math.max(0.25,Math.min(1.6,luminance[i]/median));
    dc.forEach((field,k) => data.setFloat32(start+field,(target[k]*relative-0.5)/basis.shDC,true));
    rest.forEach(field => data.setFloat32(start+field,0,true));
  }
  return output;
}
