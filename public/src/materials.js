// Original generated diffuse atlases, split into a shared mipmapped texture array.
// 0-8: concrete, plaster, steel, oak, ceramic, asphalt, canvas, skin, brick.
// 9-12: male/female survivor and legacy infected fallback; 13-16: four new infected profiles.
export const MATERIAL_ATLAS_PATH='/textures/material-atlas-v1.png';
export const FACE_ATLAS_PATH='/textures/face-atlas-v1.png';
export const INFECTED_ATLAS_PATH='/textures/infected-atlas-v2.png';
export const MATERIAL_LAYERS=17;
export function createMaterialAtlas(gl){
 const texture=gl.createTexture(),means=new Float32Array(MATERIAL_LAYERS*3).fill(.5),size=512;
 const info={texture,means,ready:false,faceReady:false,infectedReady:false};
 const active=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
 gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,size,size,MATERIAL_LAYERS,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
 gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.MIRRORED_REPEAT);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.MIRRORED_REPEAT);gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
 const ext=gl.getExtension('EXT_texture_filter_anisotropic');if(ext)gl.texParameterf(gl.TEXTURE_2D_ARRAY,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
 gl.activeTexture(active);
 const load=(path,grid,offset,flag)=>{
  const image=new Image();image.onload=()=>{
   if(gl.isContextLost())return;
   const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
   const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)return;
   const prev=gl.getParameter(gl.ACTIVE_TEXTURE);gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
   for(let i=0;i<grid*grid;i++){
    const layer=offset+i,col=i%grid,row=Math.floor(i/grid),sw=image.naturalWidth/grid,sh=image.naturalHeight/grid;
    ctx.drawImage(image,col*sw+2,row*sh+2,sw-4,sh-4,0,0,size,size);
    const pixels=ctx.getImageData(0,0,size,size).data,sums=[0,0,0];
    for(let j=0;j<pixels.length;j+=4)for(let k=0;k<3;k++)sums[k]+=pixels[j+k];
    for(let k=0;k<3;k++)means[layer*3+k]=Math.max(.05,sums[k]/(size*size*255));
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,layer,size,size,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
   }
   gl.generateMipmap(gl.TEXTURE_2D_ARRAY);info[flag]=true;gl.activeTexture(prev);
  };
  image.onerror=()=>console.warn('DEAD SIGNAL: texture atlas unavailable; procedural fallback active',path);image.src=path;
 };
 load(MATERIAL_ATLAS_PATH,3,0,'ready');load(FACE_ATLAS_PATH,2,9,'faceReady');load(INFECTED_ATLAS_PATH,2,13,'infectedReady');return info;
}
