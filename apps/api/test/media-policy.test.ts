import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateUpload,checkStoredLength,inspectProbe,canReadAsset} from '../dist/media-policy.js';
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
