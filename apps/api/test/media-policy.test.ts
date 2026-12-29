import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateUpload,checkStoredLength,inspectProbe,canReadAsset,trueDuration,RenderBudget,RENDER_BUDGET_MS} from '../dist/media-policy.js';
test('rejects executable markup, unsupported media, invalid lengths and oversized payloads',()=>{
 for(const input of [{kind:'image',contentType:'image/svg+xml',byteLength:40},{kind:'image',contentType:'image/jpeg',byteLength:-1},{kind:'image',contentType:'image/jpeg',byteLength:80*1024*1024}])assert.throws(()=>validateUpload(input));
 assert.equal(validateUpload({kind:'image',contentType:'image/jpeg',byteLength:10,fileName:'../x.jpg'}).fileName,'.._x.jpg');
});
test('completion checks object length rather than trusting the browser',()=>{
 assert.throws(()=>checkStoredLength(100,undefined));assert.throws(()=>checkStoredLength(100,90));checkStoredLength(100,100);
});
test('private assets require ownership or an actual public usage',()=>{
 assert.equal(canReadAsset('accountA','accountB',false),false);assert.equal(canReadAsset('accountA',undefined,false),false);
 assert.equal(canReadAsset('accountA','accountA',false),true);assert.equal(canReadAsset('accountA',undefined,true),true);
});
test('decoded streams establish duration and reject mismatched input',()=>{
 assert.throws(()=>inspectProbe('audio',{streams:[{codec_type:'video',width:10,height:10}],format:{duration:'90'}}));
 assert.throws(()=>inspectProbe('video',{streams:[{codec_type:'video',width:100,height:100}],format:{duration:'70'}}));
 assert.equal(inspectProbe('audio',{streams:[{codec_type:'audio'}],format:{duration:'60.5'}}).durationSeconds,60.5);
 assert.throws(()=>inspectProbe('image',{streams:[{codec_type:'video',width:12000,height:12000}]}));
});


test('common browser type aliases are stored under the standard type (M-076)', () => {
  assert.equal(validateUpload({ kind: 'audio', fileName: 'memo.m4a', contentType: 'audio/x-m4a', byteLength: 10 }).contentType, 'audio/mp4');
  assert.equal(validateUpload({ kind: 'audio', fileName: 'a.mp3', contentType: 'audio/mp3', byteLength: 10 }).contentType, 'audio/mpeg');
  assert.equal(validateUpload({ kind: 'image', fileName: 'a.jpg', contentType: 'image/jpg', byteLength: 10 }).contentType, 'image/jpeg');
  assert.throws(() => validateUpload({ kind: 'audio', fileName: 'a.m4a', contentType: 'audio/x-unknown', byteLength: 10 }), /not supported/);
});

test('the stream that was checked is named, a video stops at 4K, and the length comes from the rendered copy (M-193)',()=>{
 const two={streams:[{codec_type:'audio',index:0},{codec_type:'video',index:1,width:64,height:64},{codec_type:'video',index:2,width:16000,height:16000}]};
 assert.equal(inspectProbe('image',two).videoStream,1);
 const clip=(width:number,height:number)=>inspectProbe('video',{streams:[{codec_type:'video',index:0,width,height}],format:{duration:'10'}});
 assert.equal(clip(2160,3840).durationSeconds,10);
 assert.throws(()=>clip(7680,4320),/larger than 4K/);
 const audio=(duration:number)=>({streams:[{codec_type:'audio'}],format:{duration:String(duration)}});
 assert.equal(trueDuration('audio',60,audio(60.05)),60);
 assert.equal(trueDuration('audio',90,audio(5.1)),5.1);
 assert.equal(trueDuration('audio',null,audio(70)),70);
 assert.throws(()=>trueDuration('video',30,{streams:[{codec_type:'video',width:10,height:10}],format:{duration:'62'}}),/outside the accepted limit/);
});

test('an account past its share of rendering time waits, for an hour at most (M-193)',()=>{
 const budget=new RenderBudget();
 budget.add('a',RENDER_BUDGET_MS-1,0);assert.equal(budget.spent('a',1),false);
 budget.add('a',1,1000);assert.equal(budget.spent('a',2000),true);
 assert.equal(budget.spent('b',2000),false);
 assert.equal(budget.spent('a',3600_000),false);
});
