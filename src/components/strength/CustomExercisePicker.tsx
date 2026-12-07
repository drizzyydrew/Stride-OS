import { captureOwnerLease, getLocalDataOwner, ownerLeaseIsCurrent } from '../../lib/localDataOwner';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Host } from '@expo/ui';
import { Ionicons } from '@expo/vector-icons';
import Button from '../ui/Button';
import DisclosureBody from '../ui/DisclosureBody';
import Modal from '../ui/RecoverableModal';
import { GoalAction, GoalPicker } from '../goals/GoalLifecycleCard';
import { useColors } from '../../theme/useColors';
import { useThemeMode } from '../../store/themeStore';
import { useExerciseStore, type Exercise } from '../../store/exerciseStore';
import { useStrengthStore } from '../../store/strengthStore';
import { useCustomWorkoutStore } from '../../store/customWorkoutStore';
import { summarizeExerciseVolume, localWeekStart, lastRecordedExercise } from '../../utils/exerciseVolume';
import { exerciseIdentity, resolveExerciseMetadata } from '../../utils/exerciseCatalog';
import { mapEquipmentType, type AddExerciseInput } from '../../utils/strengthSession';
import { displayLabel, displayLabels } from '../../utils/displayLabels';
import ExerciseMuscleTags from './ExerciseMuscleTags';
import MuscleTargetGrid from './MuscleTargetGrid';
import { playNavigationHaptic } from '../layout/PageMotion';

function FilterWheel({label,value,options,onChange}:{label:string;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void}) {
  const C=useColors();const mode=useThemeMode();const[open,setOpen]=useState(false);const[draft,setDraft]=useState(value);
  return <><Pressable accessibilityRole="button" onPress={() => { setDraft(value); setOpen(true); }}
    style={[styles.filterRow, { borderBottomColor: C.separator }]}>
    <Text style={[styles.filterLabel, { color: C.text }]}>{label}</Text>
    <Text style={[styles.filterValue, { color: C.textMuted }]}>{options.find(item => item.value === value)?.label ?? 'Any'}</Text>
    <Ionicons name="chevron-forward" size={15} color={C.textMuted} accessible={false} />
  </Pressable>
    <Modal visible={open} onRequestClose={()=>setOpen(false)} presentationStyle="pageSheet">
      <ScrollView contentContainerStyle={{padding:20,paddingBottom:40,gap:16}}><Text style={{fontSize:22,fontWeight:'700',color:C.text}}>{label}</Text>
        {process.env.EXPO_OS==='ios'?<Host matchContents={{vertical:true}} colorScheme={mode} seedColor={C.primary} style={{width:'100%',height:220}}><IOSWheel label={label} value={draft} options={options} onChange={setDraft}/></Host>
          :<GoalPicker label={label} value={draft} options={options} onChange={setDraft}/>}
        <GoalAction label="Apply" onPress={()=>{onChange(draft);setOpen(false);}}/>
      </ScrollView>
    </Modal></>;
}
function IOSWheel({label,value,options,onChange}:{label:string;value:string;options:{value:string;label:string}[];onChange:(value:string)=>void}) {
  const {Picker,Text}=require('@expo/ui/swift-ui') as typeof import('@expo/ui/swift-ui');
  const m=require('@expo/ui/swift-ui/modifiers') as typeof import('@expo/ui/swift-ui/modifiers');
  return <Picker label={label} selection={value} onSelectionChange={onChange} modifiers={[m.pickerStyle('wheel'),m.frame({height:216}),m.accessibilityLabel(label)]}>
    {options.map(item=><Text key={item.value} modifiers={[m.tag(item.value)]}>{item.label}</Text>)}
  </Picker>;
}
export function filterCustomExerciseChoices(exercises:readonly Exercise[],query:string,category:string,muscle:string,equipment:string):Exercise[] {
  const q=query.trim().toLowerCase();return exercises.filter(ex=>{
    const metadata=resolveExerciseMetadata({id:ex.id,name:ex.name});
    return (!q||[ex.name,...ex.primaryMuscles,...(ex.equipment??[])].some(value=>value.toLowerCase().includes(q)))
      &&(!category||ex.category===category)&&(!muscle||[...metadata.primaryMuscles,...metadata.mobilityTargets].includes(muscle))
      &&(!equipment||(ex.equipment??metadata.equipment).includes(equipment));
  }).sort((a,b)=>a.name.localeCompare(b.name));
}
export default function CustomExercisePicker({onAdd,disabled=false}:{onAdd:(input:AddExerciseInput)=>void;disabled?:boolean}) {
  const C=useColors();const exercises=useExerciseStore(state=>state.exercises);const history=useStrengthStore(state=>state.history);const logs=useCustomWorkoutStore(state=>state.logs);
  const[query,setQuery]=useState('');const[selectedId,setSelectedId]=useState('');const[addEquipment,setAddEquipment]=useState('');const[category,setCategory]=useState('');const[muscle,setMuscle]=useState('');const[equipment,setEquipment]=useState('');const[filters,setFilters]=useState(false);const[lease]=useState(()=>captureOwnerLease());const[scopeValid,setScopeValid]=useState(true);
  useEffect(()=>getLocalDataOwner()?.onInvalidated(()=>setScopeValid(false)),[]);const[historyReady,setHistoryReady]=useState(()=>useStrengthStore.persist.hasHydrated()&&useCustomWorkoutStore.persist.hasHydrated());
  useEffect(()=>{const ready=()=>setHistoryReady(useStrengthStore.persist.hasHydrated()&&useCustomWorkoutStore.persist.hasHydrated());const a=useStrengthStore.persist.onFinishHydration(ready),b=useCustomWorkoutStore.persist.onFinishHydration(ready);ready();return()=>{a();b();};},[]);
  const selected=exercises.find(ex=>ex.id===selectedId&&ex.name===query);const choices=useMemo(()=>filterCustomExerciseChoices(exercises,query,category,muscle,equipment),[exercises,query,category,muscle,equipment]);
  const weekKey=localWeekStart(Date.now());const volume=useMemo(()=>summarizeExerciseVolume(history,Date.now(),logs),[history,logs,weekKey]);
  const muscles=[...new Set(exercises.flatMap(ex=>{const m=resolveExerciseMetadata({id:ex.id,name:ex.name});return [...m.primaryMuscles,...m.mobilityTargets];}))].sort();
  const equipmentOptions=[...new Set(exercises.flatMap(ex=>ex.equipment??[]))].sort();
  const metadata=selected?resolveExerciseMetadata({id:selected.id,name:selected.name}):null;
  const selectedEquipment=selected?.equipment?.length?selected.equipment:addEquipment?[addEquipment]:[];
  const last=selected&&historyReady?lastRecordedExercise(history,{id:selected.id,name:selected.name},mapEquipmentType(selectedEquipment)):null;
  const currentLease=captureOwnerLease();
  if(!scopeValid||!ownerLeaseIsCurrent(lease)||!currentLease||currentLease.ownerUserId!==lease?.ownerUserId||!ownerLeaseIsCurrent(currentLease))return <Text style={{color:C.textMuted}}>Account changed. Reopen the workout to search your exercises.</Text>;
  const selectedFilters = [category, muscle, equipment].filter(Boolean).length;
  const primaryMuscles = muscles.filter(value => ['chest', 'back', 'shoulders', 'core', 'glutes', 'quads', 'hamstrings', 'calves', 'biceps', 'triceps'].includes(value));
  return <View style={styles.picker}>
    <TextInput value={query} onChangeText={value=>{setQuery(value);setSelectedId('');}} accessibilityLabel="Search exercises by name or muscle" placeholder="Search exercises or muscle groups" placeholderTextColor={C.textDim}
      style={{color:C.text,fontSize:16,minHeight:48,padding:12,borderWidth:1,borderColor:C.border,borderRadius:10}} editable={!disabled}/>
    <View style={styles.filterBar}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: filters }} onPress={() => setFilters(open => !open)} style={styles.filterToggle}>
        <Ionicons name="options-outline" size={18} color={C.primary} accessible={false} />
        <Text style={[styles.filterLabel, { color: C.primary }]}>Filters{selectedFilters ? ' · ' + selectedFilters : ''}</Text>
        <Ionicons name={filters ? 'chevron-up' : 'chevron-down'} size={14} color={C.primary} accessible={false} />
      </Pressable>
      {selectedFilters > 0 && <Button label="Clear filters" size="sm" variant="tertiary" onPress={() => {
        setCategory(''); setMuscle(''); setEquipment('');
      }} />}
    </View>
    <DisclosureBody open={filters} style={[styles.filters, { borderColor: C.border }]}>
      <FilterWheel label="Focus" value={category} onChange={setCategory} options={[{value:'',label:'Any focus'},...['upper','lower','core','full_body','power','tendon_capacity','mobility_prehab'].map(value=>({value,label:displayLabel(value)}))]}/>
      {primaryMuscles.length > 0 && <>
        <Text style={[styles.filterLabel, { color: C.text, paddingVertical: 8 }]}>Target muscles</Text>
        <MuscleTargetGrid options={primaryMuscles.map(value => ({ value, label: displayLabel(value) }))}
          selected={muscle ? [muscle] : []} onSelect={value => {
            playNavigationHaptic();
            setMuscle(current => current === value ? '' : value);
            setSelectedId('');
          }} />
      </>}
      <FilterWheel label="All muscles and areas" value={muscle} onChange={setMuscle} options={[{value:'',label:'Any muscle'},...muscles.map(value=>({value,label:displayLabel(value)}))]}/>
      <FilterWheel label="Equipment" value={equipment} onChange={setEquipment} options={[{value:'',label:'Any equipment'},...equipmentOptions.map(value=>({value,label:displayLabel(value)}))]}/>
    </DisclosureBody>
    {!selected?<><Text style={{fontSize:12,color:C.textMuted}}>{choices.length} matches{choices.length>12?' · refine your search for more':''}</Text>
      {choices.slice(0,12).map(ex=>{const seen=volume.exercises[exerciseIdentity({id:ex.id,name:ex.name})];return <TouchableOpacity key={ex.id} accessibilityRole="button" accessibilityLabel={`Select ${ex.name}`} disabled={disabled} onPress={()=>{setQuery(ex.name);setSelectedId(ex.id);setAddEquipment('');}}
        style={{borderColor:C.border,borderWidth:1,borderRadius:10,padding:12,minHeight:48}}>
        <Text style={{fontSize:15,fontWeight:'700',color:C.text}}>{ex.name}</Text><ExerciseMuscleTags exercise={ex}/>
        <Text style={{fontSize:12,color:C.textMuted}}>{historyReady?`Done in ${seen?.sessions??0} saved workouts · ${seen?.workingSetsThisWeek??0} working sets this week`:'History usage is loading…'}</Text>
      </TouchableOpacity>;})}</>:<View style={{gap:6}}><Text style={{fontSize:16,fontWeight:'700',color:C.text}}>{selected.name}</Text><ExerciseMuscleTags exercise={selected}/>
      <Text style={{fontSize:13,lineHeight:19,color:C.textMuted}}>{metadata?.setup}</Text><Text style={{fontSize:13,lineHeight:19,color:C.textMuted}}>{metadata?.benefit}</Text><Text style={{fontSize:12,lineHeight:18,color:C.textMuted}}>{metadata?.adjustment}</Text>
      <Text style={{fontSize:12,color:C.textMuted}}>{displayLabels(selected.equipment??[])||'Choose the equipment for this variation'} · {historyReady?`${volume.exercises[exerciseIdentity(selected)]?.sessions??0} saved workouts`:'History loading…'}</Text>
      {last?<Text style={{fontSize:12,lineHeight:18,color:C.textMuted}}>Last time ({new Date(last.timestamp).toLocaleDateString()}): {last.sets.slice(0,3).map(set=>`${set.reps??'—'} reps${set.weight!=null?` at ${set.weight} ${set.weightUnit??'unit not recorded'}`:''}${set.rpe!=null?`, RPE ${set.rpe}`:''}`).join(' · ')}</Text>:null}
      {!selected.equipment?.length?<FilterWheel label="Equipment for this exercise" value={addEquipment} onChange={setAddEquipment} options={[{value:'',label:'Choose equipment'},...['bodyweight','barbell','dumbbell','kettlebell','cable','machine','resistance_band','suspension_trainer','other'].map(value=>({value,label:displayLabel(value)}))]}/>:null}
    </View>}
    {query.trim() && <Button label={selected?`Add ${selected.name}`:'Add custom exercise'} disabled={disabled||!query.trim()||Boolean(selected&&!selected.equipment?.length&&!addEquipment)} onPress={()=>{
      if(disabled||!query.trim()||!ownerLeaseIsCurrent(currentLease)||selected&&!selected.equipment?.length&&!addEquipment)return;onAdd({name:query.trim(),canonicalExerciseId:selected?.id,
        equipmentType:mapEquipmentType(selected?.equipment?.length?selected.equipment:addEquipment?[addEquipment]:equipment?[equipment]:[]),equipment:selected?.equipment?.length?selected.equipment:addEquipment?[addEquipment]:equipment?[equipment]:[]});setQuery('');setSelectedId('');
    }}/> }
    {!selected&&query.trim()?<Text style={{fontSize:12,color:C.textMuted}}>A custom name is kept as your own exercise. Unknown muscles are not guessed.</Text>:null}
  </View>;
}

const styles = StyleSheet.create({
  picker: { gap: 10, minWidth: 0 },
  filterBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  filterToggle: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  filters: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  filterRow: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  filterLabel: { fontSize: 14, fontWeight: '600' },
  filterValue: { fontSize: 13, flex: 1, textAlign: 'right' },
});
