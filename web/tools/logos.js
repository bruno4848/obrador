// Propuestas de logotipo OBRADOR EL INDIO — Danger Zone Warning (EL INDIO, sin modificar) + Arimo/Arial (OBRADOR)
const opentype=require('opentype.js'),fs=require('fs'),path=require('path');
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const dz=opentype.parse(ab(fs.readFileSync(process.env.DZ_FONT)));
const sans=opentype.parse(ab(fs.readFileSync(path.join(__dirname,'node_modules/@fontsource/arimo/files/arimo-latin-700-normal.woff'))));
const OUT=process.argv[2];fs.mkdirSync(OUT,{recursive:true});
const RED='#d4141c',BLACK='#0d0d0d',WHITE='#ffffff';
const n1=v=>Math.round(v*100)/100;
function pathD(cmds){return cmds.map(c=>c.type==='Z'?'Z':c.type+[c.x1,c.y1,c.x2,c.y2,c.x,c.y].filter(v=>v!==undefined).map(n1).join(' ')).join('')}
// EL INDIO: trazado exacto de la fuente, normalizado a (0,0)
function elIndio(size){const p=dz.getPath('EL INDIO',0,0,size);const b=p.getBoundingBox();p.commands.forEach(c=>{for(const k of ['x','x1','x2'])if(c[k]!==undefined)c[k]-=b.x1;for(const k of ['y','y1','y2'])if(c[k]!==undefined)c[k]-=b.y1});return{d:pathD(p.commands),w:b.x2-b.x1,h:b.y2-b.y1}}
// OBRADOR: Arimo Bold (≈Arial), tracking fijo en em, ancho objetivo
function obrador(targetW,trEm){
  const gl=[...'OBRADOR'].map(c=>sans.charToGlyph(c)),u=sans.unitsPerEm;
  const bbs=gl.map(g=>g.getBoundingBox());
  const nat=(gl.reduce((a,g)=>a+g.advanceWidth,0)-bbs[0].x1-(gl[6].advanceWidth-bbs[6].x2))/u;
  const size=targetW/(nat+6*trEm),sc=size/u,cap=sans.tables.os2.sCapHeight*sc;
  let x=-bbs[0].x1*sc;const ds=[];
  gl.forEach((g,i)=>{ds.push(pathD(g.getPath(x,cap,size).commands));x+=g.advanceWidth*sc+trEm*size});
  return{d:ds.join(''),w:targetW,h:cap,size};
}
const S=420, E=elIndio(S), W=E.w, H=E.h;
const OB=obrador(W*0.6,0.42),ox=(W-OB.w)/2;
const pad=H*0.16;
const rect=(x,y,w,h,f,extra='')=>`<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${f}" ${extra}/>`;
const svg=(w,h,body,defs='')=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n1(w)} ${n1(h)}" role="img" aria-label="Obrador El Indio"><title>Obrador El Indio</title>${defs?`<defs>${defs}</defs>`:''}${body}</svg>`;
const V={};
// A · Clásico: negro sobre blanco, barra roja corta entre las dos líneas
V.A=(ink)=>{const gap=H*0.2,bar=H*0.035;const w=W+pad*2,h=pad+OB.h+gap*2+bar+H+pad;
  return svg(w,h,`<g transform="translate(${pad} ${pad})"><g transform="translate(${n1(ox)} 0)"><path fill="${ink}" d="${OB.d}"/></g>${rect(W/2-W*0.07,OB.h+gap,W*0.14,bar,RED)}<g transform="translate(0 ${OB.h+gap*2+bar})"><path fill="${ink}" d="${E.d}"/></g></g>`)};
// B · Franja: OBRADOR recortado en una franja sólida sobre EL INDIO; filete rojo debajo
V.B=(ink)=>{const bh=OB.h*2.4,gap=H*0.07,line=H*0.03,gl=H*0.12;const w=W+pad*2,h=pad+bh+gap+H+gl+line+pad;
  const defs=`<mask id="mk"><rect width="${n1(W)}" height="${n1(bh)}" fill="#fff"/><g transform="translate(${n1(ox)} ${n1((bh-OB.h)/2)})"><path fill="#000" d="${OB.d.replace(/M/g,'M')}"/></g></mask>`;
  return svg(w,h,`<g transform="translate(${pad} ${pad})"><rect width="${n1(W)}" height="${n1(bh)}" fill="${ink}" mask="url(#mk)"/><g transform="translate(0 ${n1(bh+gap)})"><path fill="${ink}" d="${E.d}"/></g>${rect(0,bh+gap+H+gl,W*0.22,line,RED)}</g>`,defs)};
// C · Bloque: todo en negativo dentro de un bloque sólido, filete rojo fino
V.C=(ink)=>{const gap=H*0.14,line=H*0.03,p2=H*0.2;const iw=W,ih=OB.h+gap*2+line+H;const w=iw+p2*2,h=ih+p2*2;
  const defs=`<mask id="mc"><rect width="${n1(w)}" height="${n1(h)}" fill="#fff"/><g transform="translate(${n1(p2)} ${n1(p2)})"><g transform="translate(${n1(ox)} 0)"><path fill="#000" d="${OB.d}"/></g><g transform="translate(0 ${n1(OB.h+gap*2+line)})"><path fill="#000" d="${E.d}"/></g></g></mask>`;
  return svg(w,h,`<rect width="${n1(w)}" height="${n1(h)}" fill="${ink}" mask="url(#mc)"/>${rect(p2+W/2-W*0.09,p2+OB.h+gap,W*0.18,line,RED)}`,defs)};
// D · Reglas: OBRADOR centrado entre dos filetes; punto rojo al pie
V.D=(ink)=>{const gap=H*0.13,rule=H*0.022,sq=H*0.05;const ow=W*0.4,sp=(W-ow)/2;
  // OBRADOR más pequeño para dejar sitio a los filetes
  const OBs=obrador(ow,0.3);const w=W+pad*2,h=pad+OBs.h+gap+H+gap*1.3+sq+pad;
  return svg(w,h,`<g transform="translate(${pad} ${pad})">${rect(0,OBs.h/2-rule/2,(W-ow)/2-H*0.08,rule,ink)}<g transform="translate(${n1(sp)} 0)"><path fill="${ink}" d="${OBs.d}"/></g>${rect(sp+ow+H*0.08,OBs.h/2-rule/2,sp-H*0.08,rule,ink)}<g transform="translate(0 ${n1(OBs.h+gap)})"><path fill="${ink}" d="${E.d}"/></g>${rect(W-sq*3,OBs.h+gap+H+gap*1.3,sq*3,sq,RED)}</g>`)};
const names={A:'A-clasico',B:'B-franja',C:'C-bloque',D:'D-reglas'};
for(const k of Object.keys(V)){
  fs.writeFileSync(path.join(OUT,`logo-${names[k]}-negro.svg`),V[k](BLACK));
  fs.writeFileSync(path.join(OUT,`logo-${names[k]}-blanco.svg`),V[k](WHITE));
}
console.log('tracking OBRADOR (em):',OB.size,'EL INDIO',Math.round(W),'x',Math.round(H));
