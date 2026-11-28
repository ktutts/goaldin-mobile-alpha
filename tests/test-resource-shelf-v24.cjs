const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const ts=require('typescript');
const compile=(name)=>ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',name),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021,esModuleInterop:true}}).outputText;
const memory=new Map();
const AsyncStorage={async getItem(k){return memory.has(k)?memory.get(k):null;},async setItem(k,v){memory.set(k,v);}};
const matchModule={exports:{}};
vm.runInNewContext(compile('lib/resourceMatch.ts'),{module:matchModule,exports:matchModule.exports,URL,encodeURIComponent});
const shelfModule={exports:{}};
vm.runInNewContext(compile('lib/resourceShelf.ts'),{module:shelfModule,exports:shelfModule.exports,
  require(name){if(name==='@react-native-async-storage/async-storage')return AsyncStorage;if(name==='./resourceMatch')return matchModule.exports;throw new Error(name);},
  Date,Math,console});
const shelf=shelfModule.exports;
(async()=>{
  assert.equal((await shelf.loadBookmarks('alice')).length,0);
  let a=await shelf.addBookmark('alice',{title:'Guide',url:'https://example.com/guide',kind:'knowledge',source:'user-link',contextKind:'todo'});
  assert.equal(a.length,1);
  a=await shelf.addBookmark('alice',{title:'Guide again',url:'https://example.com/guide',kind:'knowledge',source:'user-link',contextKind:'todo'});
  assert.equal(a.length,1,'duplicate saved links do not multiply');
  assert.equal((await shelf.loadBookmarks('bob')).length,0,'bookmarks are scoped by user');
  await assert.rejects(()=>shelf.addBookmark('alice',{title:'Unsafe',url:'javascript:evil()',kind:'knowledge',source:'user-link',contextKind:'todo'}));
  a=await shelf.removeBookmark('alice',a[0].id);
  assert.equal(a.length,0);
  let q=await shelf.saveQuickIntent('alice','priority','  Call the shop tomorrow  ');
  assert.equal(q[0].text,'Call the shop tomorrow');
  assert.equal((await shelf.loadQuickIntents('bob')).length,0);
  q=await shelf.changeQuickIntent('alice',q[0].id,true);
  assert.equal(q[0].done,true);
  q=await shelf.removeQuickIntent('alice',q[0].id);
  assert.equal(q.length,0);
  console.log('V24 resource shelf: user isolation, secure URLs, explicit saves, quick to-dos and deletion PASS');
})().catch(e=>{console.error(e);process.exit(1)});
