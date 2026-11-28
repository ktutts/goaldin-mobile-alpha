// Identify the existing control by JSX structure and its visible text, not whitespace.
function guardSuggestedTimer(source,ts){
 const parsed=ts.createSourceFile('milestone.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 if(parsed.parseDiagnostics.length)throw Error('cannot parse workspace before suggested-timer repair');
 const hits=[];
 function walk(n){
  if(ts.isJsxElement(n)&&n.openingElement.tagName.getText(parsed)==='Pressable'){
   const styles=n.openingElement.attributes.properties.filter(a=>ts.isJsxAttribute(a)&&a.name.getText(parsed)==='style');
   if(styles.length===1&&styles[0].initializer?.getText(parsed).replace(/\s/g,'')==='{s.timerToggle}'&&n.getText(parsed).includes('SET SUGGESTED TIMER'))hits.push(n);
  }
  ts.forEachChild(n,walk);
 }
 walk(parsed);
 if(hits.length!==1)throw Error('expected exactly one SET SUGGESTED TIMER button, found '+hits.length);
 const n=hits[0], p=n.parent, start=n.getStart(parsed), end=n.end;
 // Preserve all existing conditions; wrap only the matching JSX element.
 const element=source.slice(start,end), guarded='(!fiveKRunMove ? '+element+' : null)';
 if(ts.isBinaryExpression(p)&&p.right===n&&p.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken){
  return source.slice(0,start)+guarded+source.slice(end);
 }
 if(ts.isJsxExpression(p)||ts.isParenthesizedExpression(p)||ts.isConditionalExpression(p))return source.slice(0,start)+guarded+source.slice(end);
 if(ts.isJsxElement(p)||ts.isJsxFragment(p))return source.slice(0,start)+'{'+guarded+'}'+source.slice(end);
 throw Error('unexpected parent of SET SUGGESTED TIMER button');
}
module.exports={guardSuggestedTimer};
