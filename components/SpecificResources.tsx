import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import PartnerOfferSection from '@/components/PartnerOfferSection';
import { supabase } from '@/lib/supabase';
import { getVerifiedPlusStatus } from '@/lib/plus/access';
import { addBookmark, type ResourceBookmark } from '@/lib/resourceShelf';
import type { IntentKind, ResourceKind } from '@/lib/resourceMatch';
import { validResourceUrl } from '@/lib/resourceMatch';
import {
  curatedResources, detectResourceTheme, safeSearchSeed,
  type SpecificResource,
} from '@/lib/specificResources';
const GOLD='#E8BA58', CREAM='#F1E2C9', MUTED='#BAA98D', EDGE='#5E4B2E';
const SEARCH_KINDS:{id:ResourceKind;label:string}[]=[
  {id:'knowledge',label:'Guides'},{id:'places',label:'Places'},
  {id:'experts',label:'Experts'},{id:'peers',label:'Fellow starters'},
  {id:'opportunities',label:'Opportunities'},{id:'supplies',label:'Supplies'},
];
const clean=(s:unknown,n=240):string=>typeof s==='string'?s.trim().slice(0,n):'';
const themeLabel:Record<string,string>={
 color:'Color wheel & theory',service:'Volunteering & service',repair:'Vehicle repair',
 guitar:'Guitar learning','fitness-beginner':'Beginner movement','fitness-performance':'Running performance',
 career:'Career paths',personal:'Practical planning',general:'Your topic',
};
/** Only URL-backed resources appear here. No speculative provider names or unavailable slots. */
export default function SpecificResources({subject,contextKind,goalId,userId,onSaved}:{
  subject:string; contextKind:IntentKind; goalId?:string; userId:string;
  onSaved:(items:ResourceBookmark[])=>void;
}){
  const theme=useMemo(()=>detectResourceTheme(subject),[subject]);
  const catalog=useMemo(()=>curatedResources(theme),[theme]);
  const [kind,setKind]=useState<ResourceKind>('knowledge');
  const [terms,setTerms]=useState(safeSearchSeed(theme));
  const [showSearch,setShowSearch]=useState(false);
  const [showMoreCatalog,setShowMoreCatalog]=useState(false);
  const [approveSensitive,setApproveSensitive]=useState(false);
  const [results,setResults]=useState<SpecificResource[]>([]);
  const [searchStatus,setSearchStatus]=useState('');
  const [searchedAt,setSearchedAt]=useState('');
  const [busy,setBusy]=useState(false);
  const [saving,setSaving]=useState('');
  const [activeCoach,setActiveCoach]=useState('');
  const [coachReply,setCoachReply]=useState<Record<string,{why:string;howToUse:string;check:string}>>({});
  const [error,setError]=useState('');
  // V29: PLUS comparison is opt-in; verification happens before the UI opens,
  // AND independently on the server before any AI call or quota consumption.
  const [compareOpen,setCompareOpen]=useState(false);
  const [checkingPlus,setCheckingPlus]=useState(false);
  const [compareSelected,setCompareSelected]=useState<string[]>([]);
  const [compareBusy,setCompareBusy]=useState(false);
  const [compareError,setCompareError]=useState('');
  const [compareReply,setCompareReply]=useState<{overview:string;options:Array<{url:string;fit:string;tradeoff:string;verify:string;nextAction:string}>}|null>(null);
  const [showPlusPreview,setShowPlusPreview]=useState(false);
  useEffect(()=>{setKind('knowledge');setTerms(safeSearchSeed(theme));setShowSearch(false);setApproveSensitive(false);
    setResults([]);setSearchStatus('');setCoachReply({});setShowMoreCatalog(false);setError('');
    setCompareOpen(false);setCompareSelected([]);setCompareReply(null);setCompareError('');setShowPlusPreview(false);},[theme,subject]);
  const action={borderWidth:1,borderColor:EDGE,borderRadius:9,paddingVertical:9,paddingHorizontal:10} as const;
  async function openLink(item:SpecificResource){
    if(!validResourceUrl(item.url))return setError('This resource URL is not safe to open.');
    try{await Linking.openURL(item.url);}catch{Alert.alert('Cannot open link','Please try again later.');}
  }
  async function save(item:SpecificResource){
    if(!userId || saving)return setError('Sign in to save this resource.');
    if(!validResourceUrl(item.url))return setError('This link cannot be saved.');
    setSaving(item.id);setError('');
    try{
      onSaved(await addBookmark(userId,{title:`${item.title} · ${item.organization}`.slice(0,100),
        url:item.url,kind:item.kind,source:item.origin==='curated'?'curated':'web-result',
        contextKind,goalId:goalId||undefined}));
    }catch(e:any){setError(clean(e?.message,150)||'Could not save the link.');}
    finally{setSaving('');}
  }
  async function askCoach(item:SpecificResource){
    if(!userId||activeCoach)return setError('Sign in to ask Coach.');
    setActiveCoach(item.id);setError('');
    try{
      const {data,error:invocationError}=await supabase.functions.invoke('goal-coach',{body:{
        mode:'resource-evaluate',goalId:goalId||undefined,theme,contextKind,
        resource:{title:item.title,organization:item.organization,url:item.url,
          summary:item.summary,why:item.why,origin:item.origin},
      }});
      if(invocationError||data?.error||!data?.reply?.why)
        throw new Error(data?.error||invocationError?.message||'Coach could not respond.');
      setCoachReply(old=>({...old,[item.id]:{
        why:clean(data.reply.why,550),howToUse:clean(data.reply.howToUse,320),check:clean(data.reply.check,240),
      }}));
    }catch(e:any){setError(clean(e?.message)||'Coach unavailable. Your resources have not changed.');}
    finally{setActiveCoach('');}
  }
  async function search(){
    if(busy)return;
    if(theme==='personal'&&!approveSensitive)return setError('For private situations, explicitly confirm before searching the web.');
    if(terms.trim().length<5)return setError('Enter a useful search phrase before searching.');
    setBusy(true);setError('');setResults([]);setSearchStatus('');setCompareSelected([]);setCompareReply(null);
    try{
      const {data,error:invocationError}=await supabase.functions.invoke('resource-finder',{body:{
        theme,kind,query:terms.trim().slice(0,160),goalId:goalId||undefined,
        sensitiveOptIn:theme==='personal'&&approveSensitive,
      }});
      if(invocationError||data?.error)throw new Error(data?.error||invocationError?.message||'Search unavailable.');
      const safeResults:SpecificResource[]=(Array.isArray(data?.results)?data.results:[]).slice(0,4).flatMap((r:any,index:number)=>{
        const url=validResourceUrl(clean(r?.url,1600));
        if(!url||!clean(r?.title,140))return [];
        return [{id:`web-${index}-${url}`,title:clean(r.title,140),organization:clean(r.organization,90),
          url,summary:clean(r.summary,300),why:clean(r.why,240),check:clean(r.check,240),
          kind,origin:'web-search' as const,retrievedAt:clean(r.retrievedAt,50),publishedAt:clean(r.publishedAt,50)}];
      });
      setResults(safeResults);
      setSearchStatus(clean(data?.status,40));setSearchedAt(clean(data?.searchedAt,50));
      if(!safeResults.length&&data?.status==='not-configured')setError('Live web lookup is not connected yet. Curated links above still work.');
      else if(!safeResults.length)setError('No useful live results found. Try another phrase or use the specific links above.');
    }catch(e:any){setError(clean(e?.message,200)||'Search unavailable. Curated links still work.');}
    finally{setBusy(false);}
  }
  const availableForCompare=[...catalog.slice(0,showMoreCatalog?catalog.length:2),...(showSearch?results:[])];
  function toggleCompare(url:string){
    setCompareReply(null);setCompareError('');
    setCompareSelected(old=>old.includes(url)?old.filter(x=>x!==url):old.length<3?[...old,url]:old);
  }
  async function openComparison(){
    if(checkingPlus)return;
    if(compareOpen){setCompareOpen(false);setCompareReply(null);setCompareError('');setCompareSelected([]);return;}
    setCheckingPlus(true);setCompareError('');setShowPlusPreview(false);
    try{
      const status=await getVerifiedPlusStatus();
      if(!status.active){
        setShowPlusPreview(status.configured && !status.error);
        setCompareError(status.error||'Side-by-side Coach comparison is a PLUS feature. Free links, saving and Ask Coach remain available.');
        return;
      }
      setCompareOpen(true);setCompareSelected([]);setCompareReply(null);
    }catch{setCompareError('Membership could not be verified. Free resources are still available.');}
    finally{setCheckingPlus(false);}
  }
  async function compareResources(){
    if(compareBusy||compareSelected.length<2||compareSelected.length>3)return;
    const items=compareSelected.map(url=>availableForCompare.find(r=>r.url===url)).filter((r):r is SpecificResource=>!!r);
    if(items.length!==compareSelected.length)return setCompareError('Choose the currently visible links again.');
    setCompareBusy(true);setCompareError('');setCompareReply(null);
    try{
      // Only these user-selected PUBLIC resource fields and general theme are sent.
      // Private task wording, goal IDs, reflections, health and Circle data are excluded.
      const {data,error:invokeError}=await supabase.functions.invoke('plus-resource-compare',{body:{
        theme,resources:items.map(r=>({url:r.url,title:r.title,organization:r.organization,summary:r.summary,check:r.check})),
      }});
      if(invokeError||data?.error||!data||!Array.isArray(data.options)||typeof data.overview!=='string')
        throw new Error(data?.error||invokeError?.message||'Comparison unavailable.');
      // Server already validates URL membership; repeat a basic local check.
      const options=data.options.filter((o:any)=>items.some(r=>r.url===o?.url));
      if(options.length!==items.length)throw new Error('Coach did not return a complete comparison.');
      setCompareReply({overview:clean(data.overview,500),options:options.map((o:any)=>({
        url:o.url,fit:clean(o.fit,340),tradeoff:clean(o.tradeoff,300),verify:clean(o.verify,260),nextAction:clean(o.nextAction,270),
      }))});
    }catch(e:any){setCompareError(clean(e?.message,200)||'Comparison unavailable. Free resources still work.');}
    finally{setCompareBusy(false);}
  }
  function renderResource(item:SpecificResource){
    const reply=coachReply[item.id];
    return <View key={item.id} style={{borderWidth:1,borderColor:EDGE,borderRadius:12,padding:12,gap:7,backgroundColor:'#191610'}}>
      <Text style={{color:CREAM,fontWeight:'900',fontSize:13}}>{item.title}</Text>
      {compareOpen&&<Pressable accessibilityRole="checkbox" accessibilityState={{checked:compareSelected.includes(item.url)}}
        disabled={compareBusy} onPress={()=>toggleCompare(item.url)} style={{alignSelf:'flex-start',paddingVertical:6,paddingHorizontal:10,borderRadius:8,
          borderWidth:1,borderColor:compareSelected.includes(item.url)?GOLD:EDGE}}>
        <Text style={{color:GOLD,fontWeight:'900',fontSize:11}}>{compareSelected.includes(item.url)?'✓ ADDED TO COMPARISON':'+ COMPARE THIS RESOURCE'}</Text>
      </Pressable>}
      <Text style={{color:GOLD,fontSize:11,fontWeight:'700'}}>{item.organization} · {item.origin==='curated'?'Selected reference link':'Web search result'}</Text>
      <Text style={{color:CREAM,fontSize:12,lineHeight:18}}>{item.summary}</Text>
      {!!item.why&&<Text style={{color:CREAM,fontSize:11}}>Why it may fit: {item.why}</Text>}
      <Text style={{color:MUTED,fontSize:11}}>Check: {item.check||'Check author, requirements, credibility and current details on the provider site.'}</Text>
      {item.origin==='web-search'&&<Text style={{color:MUTED,fontSize:10}}>Retrieved {item.retrievedAt||searchedAt||'recently'} · Search result is NOT independently verified.</Text>}
      <View style={{flexDirection:'row',gap:7,flexWrap:'wrap'}}>
        <Pressable accessibilityRole="link" onPress={()=>void openLink(item)} style={{...action,backgroundColor:GOLD,borderColor:GOLD}}><Text style={{color:'#1B150D',fontSize:11,fontWeight:'900'}}>OPEN ↗</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={!userId||!!saving} onPress={()=>void save(item)} style={action}><Text style={{color:GOLD,fontSize:11,fontWeight:'900'}}>{saving===item.id?'SAVING...':'SAVE'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={!userId||!!activeCoach} onPress={()=>void askCoach(item)} style={action}><Text style={{color:GOLD,fontSize:11,fontWeight:'900'}}>{activeCoach===item.id?'ASKING...':'ASK COACH'}</Text></Pressable>
      </View>
      {activeCoach===item.id&&<ActivityIndicator color={GOLD}/>}
      {!!reply&&<View style={{backgroundColor:'#282015',padding:10,borderRadius:9,gap:5}}>
        <Text style={{color:GOLD,fontWeight:'900',fontSize:11}}>COACH · HOW THIS MAY HELP</Text>
        <Text style={{color:CREAM,fontSize:12,lineHeight:18}}>{reply.why}</Text>
        {!!reply.howToUse&&<Text style={{color:CREAM,fontSize:12}}>Try: {reply.howToUse}</Text>}
        {!!reply.check&&<Text style={{color:MUTED,fontSize:11}}>Verify: {reply.check}</Text>}
      </View>}
    </View>;
  }
  return <View style={{gap:10}}>
    <Text style={{color:GOLD,fontWeight:'900',fontSize:12}}>SPECIFIC RESOURCES · {themeLabel[theme]}</Text>
    {catalog.length>0 ? <>
      <Text style={{color:MUTED,fontSize:11}}>Real links selected for this type of task. These are starting points—not proof of live availability or suitability.</Text>
      {catalog.slice(0,showMoreCatalog?catalog.length:2).map(renderResource)}
      {catalog.length>2&&<Pressable accessibilityRole="button" onPress={()=>setShowMoreCatalog(v=>!v)}><Text style={{color:GOLD,fontSize:11,textAlign:'center'}}>{showMoreCatalog?'SHOW FEWER RECOMMENDATIONS':'SEE ANOTHER RESOURCE'}</Text></Pressable>}
    </>:<Text style={{color:MUTED,fontSize:11}}>No checked resource link for this exact subject yet. You can find live web results using a search phrase you approve below.</Text>}
    <Pressable accessibilityRole="button" accessibilityState={{expanded:showSearch}} onPress={()=>setShowSearch(v=>!v)} style={action}>
      <Text style={{color:GOLD,textAlign:'center',fontWeight:'900',fontSize:11}}>{showSearch?'HIDE LIVE LOOKUP':'FIND MORE SPECIFIC RESOURCES ↗'}</Text>
    </Pressable>
    {showSearch&&<View style={{borderWidth:1,borderColor:EDGE,padding:11,borderRadius:12,gap:9}}>
      <Text style={{color:CREAM,fontSize:12,fontWeight:'700'}}>What kind of help?</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:7}}>
        {SEARCH_KINDS.map(opt=><Pressable key={opt.id} accessibilityRole="button" accessibilityState={{selected:kind===opt.id}}
          style={{borderWidth:1,borderColor:kind===opt.id?GOLD:EDGE,borderRadius:16,padding:8}}
          onPress={()=>{setKind(opt.id);setTerms(safeSearchSeed(theme,opt.id));setResults([]);setSearchStatus('');setCompareSelected([]);setCompareReply(null);}}>
          <Text style={{fontSize:11,color:kind===opt.id?GOLD:MUTED}}>{opt.label}</Text>
        </Pressable>)}
      </View>
      <Text style={{color:MUTED,fontSize:11}}>Review the terms below. Only these terms go to the search provider when you press Find. Private Goal, WHY and Circle notes are never appended automatically.</Text>
      <TextInput value={terms} onChangeText={setTerms} maxLength={160} autoCapitalize="none" style={{borderWidth:1,borderColor:EDGE,borderRadius:8,padding:10,color:CREAM,fontSize:12}} accessibilityLabel="Live resource search terms"/>
      {!!subject.trim()&&<Pressable accessibilityRole="button" onPress={()=>setTerms(subject.trim().slice(0,160))}>
        <Text style={{color:GOLD,fontSize:11}}>USE CURRENT TASK WORDS (review before searching)</Text>
      </Pressable>}
      {theme==='personal'&&<Pressable accessibilityRole="checkbox" accessibilityState={{checked:approveSensitive}} onPress={()=>setApproveSensitive(v=>!v)} style={{flexDirection:'row',gap:8,alignItems:'center'}}>
        <Ionicons name={approveSensitive?'checkbox':'square-outline'} color={GOLD} size={18}/>
        <Text style={{color:MUTED,fontSize:11,flex:1}}>I choose to send these search terms for this sensitive situation to an external web-search provider.</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" disabled={busy||(theme==='personal'&&!approveSensitive)} onPress={()=>void search()} style={{...action,backgroundColor:GOLD,opacity:busy?0.6:1}}>
        <Text style={{color:'#1A140B',textAlign:'center',fontWeight:'900',fontSize:12}}>{busy?'LOOKING UP RESOURCES...':'FIND REAL WEB RESULTS'}</Text>
      </Pressable>
      {busy&&<ActivityIndicator color={GOLD}/>}
      {searchStatus==='live'&&<Text style={{color:MUTED,fontSize:10}}>Live search returned sources. Open each site to verify current details. No booking, contact, or enrolment happened.</Text>}
      {results.map(renderResource)}
    </View>}
    {theme!=='personal'&&<View style={{borderWidth:1,borderColor:EDGE,borderRadius:12,padding:11,gap:9,backgroundColor:'#1A160F'}}>
      <Text style={{color:GOLD,fontSize:12,fontWeight:'900'}}>♛ PLUS · COMPARE REAL RESOURCES</Text>
      <Text style={{color:MUTED,fontSize:11,lineHeight:16}}>Go beyond one link: choose 2–3 visible guides, organizations or opportunities and get a practical side-by-side Coach comparison. Free resource links and Ask Coach stay available.</Text>
      <Pressable accessibilityRole="button" disabled={checkingPlus||compareBusy||availableForCompare.length<2} onPress={()=>void openComparison()}
        style={{...action,opacity:checkingPlus||availableForCompare.length<2?0.5:1}}>
        <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>{checkingPlus?'VERIFYING PLUS...':compareOpen?'CLOSE COMPARISON':'COMPARE OPTIONS WITH PLUS'}</Text>
      </Pressable>
      {availableForCompare.length<2&&<Text style={{color:MUTED,fontSize:10}}>Open more results or find another public resource to compare.</Text>}
      {compareOpen&&<>
        <Text style={{color:CREAM,fontSize:11}}>Select 2–3 resources using the gold selection controls above. Selected: {compareSelected.length}/3</Text>
        <Text style={{color:MUTED,fontSize:10,lineHeight:15}}>Only the selected resource titles, website domains, public snippets and general category go to the AI provider when you tap Compare. No private goal text, account IDs or Circle details are included. Up to 3 comparison requests per account per UTC day; 30 app-wide.</Text>
        <Pressable accessibilityRole="button" disabled={compareSelected.length<2||compareBusy} onPress={()=>void compareResources()}
          style={{backgroundColor:GOLD,borderRadius:9,padding:12,opacity:compareSelected.length<2||compareBusy?0.45:1}}>
          <Text style={{color:'#1C150A',fontWeight:'900',textAlign:'center',fontSize:12}}>{compareBusy?'COACH IS COMPARING...':'COMPARE SELECTED OPTIONS'}</Text>
        </Pressable>
        {compareBusy&&<ActivityIndicator color={GOLD}/>}
        {compareReply&&<View style={{gap:10,paddingTop:7,borderTopWidth:1,borderTopColor:EDGE}}>
          <Text style={{color:GOLD,fontSize:13,fontWeight:'900'}}>COACH · YOUR COMPARISON</Text>
          <Text style={{color:CREAM,fontSize:12,lineHeight:18}}>{compareReply.overview}</Text>
          {compareReply.options.map((option,index)=>{
            const item=availableForCompare.find(r=>r.url===option.url);
            return <View key={option.url} style={{borderWidth:1,borderColor:EDGE,borderRadius:10,padding:10,gap:5}}>
              <Text style={{color:GOLD,fontSize:12,fontWeight:'900'}}>{index+1}. {item?.title||'Resource'}</Text>
              <Text style={{color:CREAM,fontSize:11}}>Good for: {option.fit}</Text>
              <Text style={{color:MUTED,fontSize:11}}>Tradeoff: {option.tradeoff}</Text>
              <Text style={{color:MUTED,fontSize:11}}>Check: {option.verify}</Text>
              <Text style={{color:CREAM,fontSize:11}}>Possible move: {option.nextAction}</Text>
              {item&&<Pressable accessibilityRole="link" onPress={()=>void openLink(item)} style={action}>
                <Text style={{color:GOLD,fontSize:11,fontWeight:'900'}}>CHECK SOURCE ↗</Text>
              </Pressable>}
            </View>;
          })}
          <Text style={{color:MUTED,fontSize:10}}>Based on supplied summaries, not verified site visits. Check current details before deciding. No changes were made to your Path.</Text>
        </View>}
      </>}
      {!!compareError&&<Text style={{color:'#FFC0AC',fontSize:11}}>{compareError}</Text>}
      {showPlusPreview&&<Pressable accessibilityRole="button" onPress={()=>router.push('/plus-preview' as any)} style={action}>
        <Text style={{color:GOLD,fontSize:11,fontWeight:'900',textAlign:'center'}}>SEE FREE & PLUS BENEFITS</Text>
      </Pressable>}
    </View>}
    <PartnerOfferSection theme={theme} subject={subject}/>
    {!!error&&<Text style={{color:'#FFC0AC',fontSize:11}}>{error}</Text>}
  </View>;
}
