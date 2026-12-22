// peds.meta padrão para ped addon quando o pacote não traz um.

function pedsMeta(modelo, sexo, temProps) {
  const f = sexo === 'f';
  return `<?xml version="1.0" encoding="UTF-8"?>
<CPedModelInfo__InitDataList>
  <InitDatas>
    <Item>
      <Name>${modelo}</Name>
      <PropsName>${temProps ? `${modelo}_p` : 'null'}</PropsName>
      <ClipDictionaryName>${f ? 'move_f@generic' : 'move_m@generic'}</ClipDictionaryName>
      <BlendShapeFileName>null</BlendShapeFileName>
      <ExpressionSetName>${f ? 'expr_set_ambient_female' : 'expr_set_ambient_male'}</ExpressionSetName>
      <ExpressionDictionaryName>default</ExpressionDictionaryName>
      <ExpressionName>null</ExpressionName>
      <Pedtype>${f ? 'CIVFEMALE' : 'CIVMALE'}</Pedtype>
      <MovementClipSet>${f ? 'move_f@generic' : 'move_m@generic'}</MovementClipSet>
      <StrafeClipSet>move_ped_strafing</StrafeClipSet>
      <MovementToStrafeClipSet>move_ped_to_strafe</MovementToStrafeClipSet>
      <InjuredStrafeClipSet>move_strafe_injured</InjuredStrafeClipSet>
      <FullBodyDamageClipSet>dam_ko</FullBodyDamageClipSet>
      <AdditiveDamageClipSet>dam_ad</AdditiveDamageClipSet>
      <DefaultGestureClipSet>${f ? 'ANIM_GROUP_GESTURE_F_GENERIC' : 'ANIM_GROUP_GESTURE_M_GENERIC'}</DefaultGestureClipSet>
      <FacialClipsetGroupName>${f ? 'facial_clipset_group_gen_female' : 'facial_clipset_group_gen_male'}</FacialClipsetGroupName>
      <DefaultVisemeClipSet>${f ? 'ANIM_GROUP_VISEME_F_LO' : 'ANIM_GROUP_VISEME_M_LO'}</DefaultVisemeClipSet>
      <SidestepClipSet>CLIP_SET_ID_INVALID</SidestepClipSet>
      <PoseMatcherName>${f ? 'Female' : 'Male'}</PoseMatcherName>
      <PoseMatcherProneName>${f ? 'Female_prone' : 'Male_prone'}</PoseMatcherProneName>
      <GetupSetHash>NMBS_SLOW_GETUPS</GetupSetHash>
      <CreatureMetadataName>null</CreatureMetadataName>
      <DecisionMakerName>DEFAULT</DecisionMakerName>
      <MotionTaskDataSetName>STANDARD_PED</MotionTaskDataSetName>
      <DefaultTaskDataSetName>STANDARD_PED</DefaultTaskDataSetName>
      <PedCapsuleName>${f ? 'STANDARD_FEMALE' : 'STANDARD_MALE'}</PedCapsuleName>
      <PedLayoutName />
      <PedComponentSetName />
      <PedComponentClothName />
      <PedIKSettingsName />
      <TaskDataName />
      <IsStreamedGfx value="false" />
      <AmbulanceShouldRespond value="true" />
      <CanRideBikeWithNoHelmet value="false" />
      <CanSpawnInCar value="true" />
      <IsHeadBlendPed value="false" />
      <bOnlyBulkyItemVariations value="false" />
      <RelationshipGroup>${f ? 'CIVFEMALE' : 'CIVMALE'}</RelationshipGroup>
      <NavCapabilitiesName>STANDARD_PED</NavCapabilitiesName>
      <PerceptionInfo>DEFAULT_PERCEPTION</PerceptionInfo>
      <DefaultBrawlingStyle>BS_AI</DefaultBrawlingStyle>
      <DefaultUnarmedWeapon>WEAPON_UNARMED</DefaultUnarmedWeapon>
      <Personality>Streetthug</Personality>
      <CombatInfo>DEFAULT</CombatInfo>
      <VfxInfoName>VFXPEDINFO_HUMAN_GENERIC</VfxInfoName>
      <AmbientClipsForFlee>FLEE</AmbientClipsForFlee>
      <Radio1>RADIO_GENRE_PUNK</Radio1>
      <Radio2>RADIO_GENRE_JAZZ</Radio2>
      <FUpOffset value="0.000000" />
      <RUpOffset value="0.000000" />
      <FFrontOffset value="0.000000" />
      <RFrontOffset value="0.147000" />
      <MinActivationImpulse value="20.000000" />
      <Stubble value="0.000000" />
      <HDDist value="3.000000" />
      <TargetingThreatModifier value="1.000000" />
      <KilledPerceptionRangeModifer value="-1.000000" />
      <Sexiness />
      <Age value="0" />
      <MaxPassengersInCar value="0" />
      <ExternallyDrivenDOFs />
      <PedVoiceGroup>${f ? 'A_F_Y_GENERICFEMALE_01_WHITE_PVG' : 'A_M_M_GENERICMALE_01_WHITE_PVG'}</PedVoiceGroup>
      <AnimalAudioObject />
      <AbilityType>SAT_NONE</AbilityType>
      <ThermalBehaviour>TB_WARM</ThermalBehaviour>
      <SuperlodType>SLOD_HUMAN</SuperlodType>
      <ScenarioPopStreamingSlot>SCENARIO_POP_STREAMING_NORMAL</ScenarioPopStreamingSlot>
      <DefaultSpawningPreference>DSP_NORMAL</DefaultSpawningPreference>
      <DefaultRemoveRangeMultiplier value="1.000000" />
      <AllowCloseSpawning value="false" />
    </Item>
  </InitDatas>
</CPedModelInfo__InitDataList>
`;
}

module.exports = { pedsMeta };
