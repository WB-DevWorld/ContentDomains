/** The longest file of each kind, in seconds. */
export const MAX_SECONDS={video:60,audio:300} as const;
/** 4K, either way up. Matlao shows clips 720 px across (M-237), and a phone's 4K is the most it makes. */
const MAX_VIDEO_PIXELS=4096*2304;
export type MediaKind = 'image'|'video'|'audio';
export const MAX_UPLOAD_BYTES=64*1024*1024;
const allowed:Record<MediaKind,Set<string>>={
 image:new Set(['image/jpeg','image/png','image/webp']),
 video:new Set(['video/mp4','video/webm','video/quicktime']),
 audio:new Set(['audio/mpeg','audio/mp4','audio/aac','audio/ogg','audio/webm','audio/wav','audio/x-wav','video/webm']),
};
const TYPE_ALIASES:Record<string,string>={'audio/x-m4a':'audio/mp4','audio/m4a':'audio/mp4','audio/mp4a-latm':'audio/mp4','audio/x-mp4':'audio/mp4','audio/mp3':'audio/mpeg','audio/x-mp3':'audio/mpeg','audio/mpeg3':'audio/mpeg','audio/wave':'audio/wav','audio/vnd.wave':'audio/wav','audio/x-aac':'audio/aac','image/jpg':'image/jpeg','image/pjpeg':'image/jpeg'};
export function validateUpload(value:unknown):{fileName:string;contentType:string;byteLength:number;kind:MediaKind;clientRequestId?:string} {
 if(!value || typeof value!=='object')throw new Error('Upload information is required.');
 const v=value as Record<string,unknown>;
 const kind=v.kind as MediaKind;
 const raw=typeof v.contentType==='string'?v.contentType.toLowerCase().split(';')[0].trim():'';
 // Common browser aliases (an iPhone .m4a is audio/x-m4a in Chrome) are stored under the standard name (M-076).
 const contentType=TYPE_ALIASES[raw]??raw;
 if(!allowed[kind]?.has(contentType))throw new Error('This media format is not supported.');
 if(!Number.isSafeInteger(v.byteLength)||Number(v.byteLength)<=0||Number(v.byteLength)>MAX_UPLOAD_BYTES)throw new Error('Choose a file up to 64 MB.');
 if(v.clientRequestId!==undefined&&(typeof v.clientRequestId!=='string'||!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(v.clientRequestId)))throw new Error('The upload request could not be identified.');
 const fileName=String(v.fileName||'upload').replace(/[\u0000-\u001f/\\]/g,'_').slice(0,160);
 return {fileName,contentType,byteLength:Number(v.byteLength),kind,...(typeof v.clientRequestId==='string'?{clientRequestId:v.clientRequestId.toLowerCase()}:{})};
}
export function canReadAsset(ownerId:string,actorAccountId:string|undefined,publicUsage:boolean):boolean {
 return ownerId===actorAccountId || publicUsage;
}
export function checkStoredLength(expected:number,actual:number|undefined):void {
 if(!Number.isSafeInteger(actual)||actual!==expected)throw new Error('Uploaded file size did not match. Upload again.');
}
/** The uploaded file itself can't be used: broken, too long or too large. Matlao is not at fault (M-172). */
export class UnusableMedia extends Error{}
/**
 * Checks what ffprobe read from a file. A recording made in the browser (MediaRecorder WebM)
 * has no duration in its header, so with deferDuration a missing duration is allowed here and
 * the caller measures the rendered copy instead, then checks it again without deferDuration.
 * A duration that is present is always checked.
 */
export function inspectProbe(kind:MediaKind,probe:any,options:{deferDuration?:boolean}={}):{durationSeconds:number|null;width:number|null;height:number|null;videoStream:number|null} {
 const streams=Array.isArray(probe?.streams)?probe.streams:[];
 const video=streams.find((s:any)=>s.codec_type==='video' && !s.disposition?.attached_pic);
 const audio=streams.find((s:any)=>s.codec_type==='audio');
 const duration=Number(probe?.format?.duration ?? audio?.duration ?? video?.duration);
 if(kind==='audio'&&!audio)throw new UnusableMedia('The recording has no decodable audio.');
 if((kind==='image'||kind==='video')&&!video)throw new UnusableMedia('The visual media could not be decoded.');
 const unknown=!Number.isFinite(duration);
 if(kind!=='image'&&!(unknown&&options.deferDuration)&&(unknown||duration<=0||duration>(kind==='audio'?MAX_SECONDS.audio:MAX_SECONDS.video)))throw new UnusableMedia(unknown?'The length of this recording could not be read. Record or export it again.':'Media duration is outside the accepted limit.');
 const width=video?Number(video.width):null,height=video?Number(video.height):null;
 if(video&&(!width||!height||width*height>40_000_000||width>12000||height>12000))throw new UnusableMedia('The image dimensions are outside the accepted limit.');
 if(kind==='video'&&width!*height!>MAX_VIDEO_PIXELS)throw new UnusableMedia('This video is larger than 4K. Save it as 4K or smaller and upload it again.');
 // The stream that was checked is the one to render: a file can hold several pictures of different sizes.
 const videoStream=video&&Number.isSafeInteger(video.index)?Number(video.index):null;
 return {durationSeconds:kind==='image'||unknown?null:duration,width,height,videoStream};
}


/**
 * How long a file really is. A header can say anything, so the rendered copy decides when the two
 * differ by more than a second. Within a second the header stays: encoding adds a few hundredths,
 * which must not push a recording of exactly 60 seconds over a limit.
 */
export function trueDuration(kind:'video'|'audio',header:number|null,rendered:any):number {
 const measured=Number(rendered?.format?.duration);
 if(header!==null&&Number.isFinite(measured)&&Math.abs(measured-header)<=1)return header;
 return inspectProbe(kind,rendered).durationSeconds!;
}

/** Rendering time one account may use before its next files wait for everyone else's. */
export const RENDER_BUDGET_MS=8*60*1000;
const RENDER_WINDOW_MS=60*60*1000;
/** Rendering time per account in the last hour, in this worker. */
export class RenderBudget {
 private readonly used=new Map<string,{at:number;ms:number}[]>();
 add(account:string,ms:number,now=Date.now()){this.used.set(account,[...this.recent(account,now),{at:now,ms}]);}
 spent(account:string,now=Date.now()){return this.recent(account,now).reduce((sum,one)=>sum+one.ms,0)>=RENDER_BUDGET_MS;}
 private recent(account:string,now:number){
  const kept=(this.used.get(account)??[]).filter(one=>now-one.at<RENDER_WINDOW_MS);
  if(kept.length)this.used.set(account,kept);else this.used.delete(account);
  return kept;
 }
}
