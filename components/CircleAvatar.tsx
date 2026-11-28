import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Image, StyleSheet, Text, View } from 'react-native';
import BrandCrown from './BrandCrown';
import { supabase } from '@/lib/supabase';

type Props = { memberId: string; name: string; size?: number; fallback?: 'crown'; refreshKey?: number };
type Photo = { memberId:string; viewer:string; uri:string; expires:number };
export default function CircleAvatar({ memberId, name, size = 48, fallback, refreshKey = 0 }: Props) {
  const [photo,setPhoto]=useState<Photo|null>(null);
  const [viewer,setViewer]=useState('');
  useFocusEffect(useCallback(() => {
    let active=true, generation=0, owner='';
    setPhoto(null);setViewer('');
    async function loadAvatar() {
      const request=++generation;
      if(!active||!memberId)return;
      try {
        const session=await supabase.auth.getSession();
        const id=session.data.session?.user.id||'';
        if(!active||request!==generation)return;
        if(owner!==id){owner=id;setViewer(id);setPhoto(null);}
        if(!id){setPhoto(null);return;}
        const {data,error}=await supabase.rpc('circle_member_avatar',{p_member_id:memberId});
        if(!active||request!==generation||owner!==id)return;
        if(error||typeof data!=='string'||!data){setPhoto(null);return;}
        const {data:signed,error:signError}=await supabase.storage.from('circle-avatars').createSignedUrl(data,300);
        if(!active||request!==generation||owner!==id)return;
        if(signError||!signed?.signedUrl){setPhoto(null);return;}
        setPhoto({memberId,viewer:id,uri:signed.signedUrl,expires:Date.now()+290000});
      } catch { if(active&&request===generation)setPhoto(null); }
    }
    const auth=supabase.auth.onAuthStateChange((_event,session)=>{
      const next=session?.user.id||'';
      if(next!==owner){generation++;owner=next;setViewer(next);setPhoto(null);if(next)setTimeout(()=>{if(active&&owner===next)void loadAvatar();},0);}
    });
    void loadAvatar();
    const foreground=AppState.addEventListener('change',state=>{if(state==='active'){setPhoto(null);void loadAvatar();}});
    // Renew short-lived signed links while a screen remains open. Authorization is rechecked on every refresh.
    const refresh=setInterval(()=>{if(AppState.currentState==='active')void loadAvatar();},240000);
    const expiry=setInterval(()=>setPhoto(old=>old&&old.expires<=Date.now()?null:old),15000);
    return()=>{active=false;generation++;foreground.remove();auth.data.subscription.unsubscribe();clearInterval(refresh);clearInterval(expiry);setPhoto(null);};
  },[memberId,refreshKey]));
  const uri=photo&&photo.memberId===memberId&&photo.viewer===viewer&&viewer&&photo.expires>Date.now()?photo.uri:null;
  const initials=(name||'?').trim().split(/\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()||'').join('')||'?';
  return <View style={[styles.avatar,{width:size,height:size,borderRadius:size/2}]}>
    {uri?<Image source={{uri}} style={{width:size,height:size,borderRadius:size/2}} onError={()=>setPhoto(old=>old?.uri===uri?null:old)} />
      :fallback==='crown'?<BrandCrown size={size*.60}/>:<Text style={[styles.initials,{fontSize:size*.34}]}>{initials}</Text>}
  </View>;
}
const styles=StyleSheet.create({avatar:{backgroundColor:'#1A1608',borderWidth:1,borderColor:'#E8B93A',alignItems:'center',justifyContent:'center',overflow:'hidden'},initials:{color:'#E8B93A',fontWeight:'900'}});
