/* Change only timestamp metadata in a downloaded copy; never re-encode JPEG pixels. */
const pad=(n,l=2)=>String(n).padStart(l,"0");
const dt=(d,utc=false)=>{const a=k=>d["get"+(utc?"UTC":"")+k]();return pad(a("FullYear"),4)+":"+pad(a("Month")+1)+":"+pad(a("Date"))+" "+pad(a("Hours"))+":"+pad(a("Minutes"))+":"+pad(a("Seconds"))};
const tz=d=>{const n=-d.getTimezoneOffset();return (n<0?"-":"+")+pad(Math.floor(Math.abs(n)/60))+":"+pad(Math.abs(n)%60)};
const ascii=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n));
const dateTags=new Set([0x0132,0x9003,0x9004]),zoneTags=new Set([0x9010,0x9011,0x9012]),subTags=new Set([0x9290,0x9291,0x9292]);
function scan(b){
 if(b[0]!==255||b[1]!==216)return null;let p=2,segments=[];
 while(p+4<=b.length){if(b[p]!==255)return null;const mark=p;while(p<b.length&&b[p]===255)p++;const t=b[p++];if(t===218||t===217)return {segments,end:mark};if(t===1||(t>=208&&t<=215))continue;const n=b[p]*256+b[p+1];if(!Number.isFinite(n)||n<2||p+n>b.length)return null;if(t===225)segments.push({start:p+2,end:p+n});p+=n;}return null;
}
function exif(b,s){
 const base=s.start+6,end=s.end;if(end-base<8||ascii(b,s.start,6)!=="Exif\0\0")return [];
 const order=ascii(b,base,2),le=order==="II";if(!le&&order!=="MM")return [];
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=p=>v.getUint16(p,le),u32=p=>v.getUint32(p,le);
 if(u16(base+2)!==42)return [];const fields=[],seen=new Set();
 function walk(off,depth){const p=base+off;if(!off||depth>3||seen.has(off)||p<base+8||p+2>end)return;seen.add(off);const n=u16(p);if(n>4096||p+2+n*12>end)return;
 for(let i=0;i<n;i++){const e=p+2+12*i,t=u16(e),type=u16(e+2),c=u32(e+4);if(t===0x8769&&type===4&&c===1){walk(u32(e+8),depth+1);continue;}if(type!==2||c<2||c>40||(!dateTags.has(t)&&!zoneTags.has(t)&&!subTags.has(t)))continue;const at=c<=4?e+8:base+u32(e+8);if(at>=base&&at+c<=end)fields.push({tag:t,pos:at,count:c});}}
 walk(u32(base+4),0);return fields;
}
function xmp(b,s,dates){
 const pre="http://ns.adobe.com/xap/1.0/\0";if(s.end-s.start<pre.length||ascii(b,s.start,pre.length)!==pre)return [];
 const start=s.start+pre.length,xml=new TextDecoder("latin1").decode(b.subarray(start,s.end)),fields=[];
 for(const m of xml.matchAll(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?/g)){
 const before=xml.slice(Math.max(0,m.index-110),m.index),named=/(?:DateTimeOriginal|DateTimeDigitized|DateCreated|CreateDate|ModifyDate|MetadataDate|DateTime)\s*(?:=\s*["']|>\s*)$/i.test(before),old=m[0].slice(0,19).replace(/-/g,":").replace("T"," ");if(named||dates.has(old))fields.push({pos:start+m.index,value:m[0]});}
 return fields;
}
function xmpValue(value,d){
 const utc=value.endsWith("Z"),prefix=dt(d,utc).replace(/^(\d{4}):(\d{2}):(\d{2}) /,"$1-$2-$3T"),fraction=value.match(/\.\d+/)?.[0]||"",suffix=value.match(/(?:Z|[+-]\d{2}:\d{2})$/)?.[0]||"",digits=pad(d.getMilliseconds(),3).padEnd(Math.max(3,fraction.length-1),"0");
 return prefix+(fraction?"."+digits.slice(0,fraction.length-1):"")+(suffix?(utc?"Z":tz(d)):"");
}
export async function prepareDatedPhoto(original){
 let size=Math.min(original.size,256*1024),b,parsed;
 for(;;){b=new Uint8Array(await original.slice(0,size).arrayBuffer());parsed=scan(b);if(parsed||size>=Math.min(original.size,4*1024*1024)||b[0]!==255||b[1]!==216)break;size=Math.min(original.size,size*2,4*1024*1024);}
 const fields=parsed?parsed.segments.flatMap(s=>exif(b,s)):[],dates=new Set(fields.filter(f=>dateTags.has(f.tag)).map(f=>ascii(b,f.pos,Math.min(f.count,19)))),xml=parsed?parsed.segments.flatMap(s=>xmp(b,s,dates)):[],prefix=parsed?b.slice(0,parsed.end):new Uint8Array(0);
 return {file:original,size:original.size,stamp(d=new Date()){
 const changed=prefix.slice();
 for(const f of fields){const value=dateTags.has(f.tag)?dt(d):zoneTags.has(f.tag)?tz(d):pad(d.getMilliseconds(),3).padEnd(Math.max(3,f.count-1),"0").slice(0,f.count-1);if(value.length>f.count-1)continue;changed.fill(0,f.pos,f.pos+f.count);for(let i=0;i<value.length;i++)changed[f.pos+i]=value.charCodeAt(i);}
 for(const f of xml){const value=xmpValue(f.value,d);if(value.length===f.value.length)for(let i=0;i<value.length;i++)changed[f.pos+i]=value.charCodeAt(i);}
 return new File([changed,original.slice(changed.length)],original.name,{type:original.type,lastModified:d.getTime()});
 }};
}
