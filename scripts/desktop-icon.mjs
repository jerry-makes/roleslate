// Build the Windows application artwork from the same vector as the workbench shell.
import {deflateSync} from 'node:zlib';
import {mkdir,writeFile} from 'node:fs/promises';
import {brandSize,brandRadius,brandBackground,brandFaces} from '../app/brand-icon.mjs';

const sizes=[16,24,32,48,64,128,256];
const rgb=hex=>[1,3,5].map(i=>Number.parseInt(hex.slice(i,i+2),16));
const background=rgb(brandBackground),faces=brandFaces.map(([fill,points])=>[rgb(fill),points]);
const inside=(points,x,y)=>{
 let hit=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [xi,yi]=points[i],[xj,yj]=points[j];
  if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)hit=!hit;
 }
 return hit;
};
function color(x,y){
 const dx=Math.max(brandRadius-x,0,x-brandSize+brandRadius),dy=Math.max(brandRadius-y,0,y-brandSize+brandRadius);
 if(dx*dx+dy*dy>brandRadius*brandRadius)return null;
 for(let i=faces.length-1;i>=0;i--)if(inside(faces[i][1],x,y))return faces[i][0];
 return background;
}
function crc(bytes){
 let c=0xffffffff;
 for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
 return (c^0xffffffff)>>>0;
}
function chunk(type,data){
 const name=Buffer.from(type),size=Buffer.alloc(4),sum=Buffer.alloc(4);
 size.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([name,data])));
 return Buffer.concat([size,name,data,sum]);
}
function raster(size){
 const stride=1+size*4,raw=Buffer.alloc(size*stride),scale=brandSize/size,samples=4;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  let r=0,g=0,b=0,a=0;
  for(let v=0;v<samples;v++)for(let u=0;u<samples;u++){
   const hit=color((x+(u+.5)/samples)*scale,(y+(v+.5)/samples)*scale);
   if(hit){r+=hit[0];g+=hit[1];b+=hit[2];a++;}
  }
  if(a)raw.set([Math.round(r/a),Math.round(g/a),Math.round(b/a),Math.round(a*255/(samples*samples))],y*stride+1+x*4);
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const images=sizes.map(raster),directory=Buffer.alloc(6+16*images.length);
directory.writeUInt16LE(1,2);directory.writeUInt16LE(images.length,4);
let offset=directory.length;
for(const [i,size] of sizes.entries()){
 const entry=6+16*i,image=images[i];
 directory[entry]=directory[entry+1]=size%256;
 directory.writeUInt16LE(1,entry+4);directory.writeUInt16LE(32,entry+6);
 directory.writeUInt32LE(image.length,entry+8);directory.writeUInt32LE(offset,entry+12);
 offset+=image.length;
}
const out=new URL('../desktop/assets/',import.meta.url);
await mkdir(out,{recursive:true});
await writeFile(new URL('icon.png',out),images.at(-1));
await writeFile(new URL('icon.ico',out),Buffer.concat([directory,...images]));
