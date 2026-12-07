import Button from '../../../src/components/ui/Button';
import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import MovementLabCreateGate from '../../../src/components/movement/MovementLabCreateGate';
import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import Modal from '../../../src/components/ui/RecoverableModal';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useProAccess } from '../../../src/hooks/useProAccess';
import { useMovementLabWork } from '../../../src/hooks/useMovementLabWork';
import type { MovementLabWork } from '../../../src/lib/movementLabAccess';
import ProAccessNotice from '../../../src/components/subscription/ProAccessNotice';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';

import { useMovementStore } from '../../../src/store/movementStore';
import { useAuthStore }     from '../../../src/store/authStore';
import { copyVideoToMovementStorage, uploadMovementVideo } from '../../../src/lib/movementVideoStorage';
import {
  MOVEMENT_VIDEO_PICKER_OPTIONS,
  prepareImportedMovementVideo,
} from '../../../src/lib/movementMediaImport';
import { ANALYSIS_KIND_INFO } from '../../../src/utils/movementEngine';
import { normalizeAnalysisKind } from '../../../src/utils/measurementMatrix';
import FeatureTourTarget from '../../../src/components/featureTour/FeatureTourTarget';
import { useFeatureTour } from '../../../src/components/featureTour/FeatureTourProvider';
import { colors }  from '../../../src/theme/colors';
import { useColors } from '../../../src/theme/useColors';
import { spacing } from '../../../src/theme/spacing';
import { FontSize, FontWeight, Radius } from '../../../src/theme/tokens';
import type {
  MovementAnalysis,
  MovementAnalysisKind,
  MovementAnalysisType,
  MovementActivity,
  MovementViewAngle,
} from '../../../src/types/movement';

// ─── Types ───────────────────────────────────────────────────────────────────

type AddVideoForm = {
  title:        string;
  date:         string;
  analysisType: MovementAnalysisType;
  activity:     MovementActivity;
  view:         MovementViewAngle;
  notes:        string;
  localUri?:    string;
  fileName?:    string;
};

// ─── Constants ────────────────────────────────────────────────────────────────

const ANALYSIS_TYPES: { key: MovementAnalysisType; label: string }[] = [
  { key: 'running_gait',      label: 'Running Gait' },
  { key: 'bike_fit',          label: 'Bike Fit'     },
  { key: 'lifting_mechanics', label: 'Lifting'       },
  { key: 'mobility',          label: 'Mobility'      },
  { key: 'other',             label: 'Other'         },
];

const ACTIVITIES: { key: MovementActivity; label: string }[] = [
  { key: 'running',    label: 'Running'   },
  { key: 'walking',    label: 'Walking'   },
  { key: 'cycling',    label: 'Cycling'   },
  { key: 'squat',      label: 'Squat'     },
  { key: 'deadlift',   label: 'Deadlift'  },
  { key: 'lunge',      label: 'Lunge'     },
  { key: 'step_down',  label: 'Step Down' },
  { key: 'jump',       label: 'Jump'      },
  { key: 'other',      label: 'Other'     },
];

const VIEW_ANGLES: { key: MovementViewAngle; label: string }[] = [
  { key: 'side',      label: 'Side'    },
  { key: 'front',     label: 'Front'   },
  { key: 'rear',      label: 'Rear'    },
  { key: 'unknown',   label: 'Unknown' },
];

const ANALYSIS_KINDS: Exclude<MovementAnalysisKind, 'lunge_single_leg'>[] = [
  'running_gait',
  'bike_fit',
  'squat',
  'deadlift',
  'single_leg_control',
  'lunge',
  'general',
];

const RECENT_ANALYSIS_COUNT = 2;

// ─── Add Video Modal ──────────────────────────────────────────────────────────

function AddVideoModal({
  visible,
  onClose,
  onAdd,
  uploading,
  work,
}: {
  visible:   boolean;
  onClose:   () => void;
  onAdd:     (form: AddVideoForm) => void;
  uploading: boolean;
  work: MovementLabWork | null;
}) {
  const access = useMovementLabWork();
  const today = new Date().toISOString().split('T')[0];
  const [form, setForm] = useState<AddVideoForm>({
    title:        '',
    date:         today,
    analysisType: 'running_gait',
    activity:     'running',
    view:         'side',
    notes:        '',
  });
  const [preparingVideo, setPreparingVideo] = useState(false);
  const [videoImportError, setVideoImportError] = useState<string | null>(null);
  const [retryAsset, setRetryAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);

  function patch<K extends keyof AddVideoForm>(key: K, val: AddVideoForm[K]) {
    setForm(prev => ({ ...prev, [key]: val }));
  }

  async function handlePickVideo() {
    if (!await access.refresh(work)) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!await access.refresh(work)) return;
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'StrideOS needs access to your photo library to select a video.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync(MOVEMENT_VIDEO_PICKER_OPTIONS);
    if (!await access.refresh(work)) return;

    if (!result.canceled && result.assets.length > 0) {
      await prepareVideoAsset(result.assets[0]);
    }
  }

  async function prepareVideoAsset(asset: ImagePicker.ImagePickerAsset) {
    if (!await access.refresh(work)) return;
    setPreparingVideo(true);
    setVideoImportError(null);
    setRetryAsset(asset);
    const prepared = await prepareImportedMovementVideo({
      uri: asset.uri,
      fileName: asset.fileName,
      duration: asset.duration,
      fileSize: asset.fileSize,
      mimeType: asset.mimeType,
    });
    setPreparingVideo(false);
    if (!await access.refresh(work)) return;
    if (!prepared.ok) {
      setVideoImportError(prepared.error.message);
      return;
    }
    setRetryAsset(null);
    const ext = (prepared.video.fileName ?? prepared.video.uri).split('.').pop() ?? 'mp4';
    patch('localUri', prepared.video.uri);
    patch('fileName', prepared.video.fileName ?? `video_${Date.now()}.${ext}`);
  }

  async function handleAdd() {
    if (!await access.refresh(work)) return;
    if (!form.title.trim()) return;
    onAdd(form);
    setForm({
      title: '', date: today, analysisType: 'running_gait',
      activity: 'running', view: 'side', notes: '',
      localUri: undefined, fileName: undefined,
    });
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={m.root}>
        <View style={m.header}>
          <Pressable onPress={onClose} disabled={uploading}>
            <Text style={[m.cancel, uploading && { opacity: 0.4 }]}>Cancel</Text>
          </Pressable>
          <Text style={m.title}>New Analysis</Text>
          <Pressable onPress={handleAdd} disabled={!form.title.trim() || uploading}>
            <Text style={[m.add, (!form.title.trim() || uploading) && m.addDisabled]}>
              {uploading ? 'Uploading…' : 'Add'}
            </Text>
          </Pressable>
        </View>

        <ScrollView style={m.body} showsVerticalScrollIndicator={false}>
          <View style={m.section}>
            <Text style={m.label}>TITLE</Text>
            <TextInput
              style={m.input}
              value={form.title}
              onChangeText={v => patch('title', v)}
              placeholder="e.g. Easy run gait check, Back squat"
              placeholderTextColor={colors.textSubtle}
            />
          </View>

          <View style={m.section}>
            <Text style={m.label}>ANALYSIS TYPE</Text>
            <View style={m.pills}>
              {ANALYSIS_TYPES.map(opt => (
                <Pressable
                  key={opt.key}
                  style={[m.pill, form.analysisType === opt.key && m.pillActive]}
                  onPress={() => patch('analysisType', opt.key)}
                >
                  <Text style={[m.pillTxt, form.analysisType === opt.key && m.pillTxtActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={m.section}>
            <Text style={m.label}>ACTIVITY</Text>
            <View style={m.pills}>
              {ACTIVITIES.map(opt => (
                <Pressable
                  key={opt.key}
                  style={[m.pill, form.activity === opt.key && m.pillActive]}
                  onPress={() => patch('activity', opt.key)}
                >
                  <Text style={[m.pillTxt, form.activity === opt.key && m.pillTxtActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={m.section}>
            <Text style={m.label}>CAMERA ANGLE</Text>
            <View style={m.pills}>
              {VIEW_ANGLES.map(opt => (
                <Pressable
                  key={opt.key}
                  style={[m.pill, form.view === opt.key && m.pillActive]}
                  onPress={() => patch('view', opt.key)}
                >
                  <Text style={[m.pillTxt, form.view === opt.key && m.pillTxtActive]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={m.section}>
            <Text style={m.label}>NOTES (OPTIONAL)</Text>
            <TextInput
              style={[m.input, m.inputMulti]}
              value={form.notes}
              onChangeText={v => patch('notes', v)}
              placeholder="Warm-up miles, how you felt, injury context..."
              placeholderTextColor={colors.textSubtle}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </View>

          <View style={m.section}>
            <Text style={m.label}>VIDEO (OPTIONAL)</Text>
            <Pressable style={[m.videoPicker, preparingVideo && { opacity: 0.5 }]} onPress={handlePickVideo} disabled={preparingVideo}>
              {form.localUri ? (
                <View style={m.videoPickerSelected}>
                  <Text style={m.videoPickerIcon}>🎥</Text>
                  <Text style={m.videoPickerTxt} numberOfLines={1}>{form.fileName}</Text>
                  <Text style={m.videoPickerChange}>Change</Text>
                </View>
              ) : (
                <View style={m.videoPickerEmpty}>
                  <Text style={m.videoPickerIcon}>📹</Text>
                  <Text style={m.videoPickerTxt}>{preparingVideo ? 'Preparing video…' : 'Choose from camera roll'}</Text>
                </View>
              )}
            </Pressable>
            {videoImportError ? (
              <View style={{ gap: spacing.xs }}>
                <Text style={m.uploadTxt}>{videoImportError}</Text>
                {retryAsset ? (
                  <Pressable style={m.videoPicker} onPress={() => void prepareVideoAsset(retryAsset)} disabled={preparingVideo}>
                    <Text style={m.videoPickerChange}>Retry Video Import</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {uploading && (
              <View style={m.uploadRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={m.uploadTxt}>Uploading video securely…</Text>
              </View>
            )}
          </View>

          <View style={m.aiNote}>
            <Text style={m.aiNoteTitle}>Structured video analysis</Text>
            <Text style={m.aiNoteSub}>
              Upload a clip, tag the movement context, then open the analysis to record
              gait, lifting, and joint-angle findings in one place.
            </Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function MovementRow({
  title,
  subtitle,
  onPress,
  expanded,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
  expanded?: boolean;
}) {
  const C = useColors();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      style={({ pressed }) => [
        s.row,
        { borderTopColor: C.border, backgroundColor: pressed ? C.cardAlt : 'transparent' },
      ]}
      onPress={onPress}
    >
      <View style={s.rowCopy}>
        <Text style={[s.rowTitle, { color: C.text }]}>{title}</Text>
        {subtitle ? <Text style={[s.helper, { color: C.textMuted }]}>{subtitle}</Text> : null}
      </View>
      <Ionicons
        accessible={false}
        name={expanded === undefined ? 'chevron-forward' : expanded ? 'chevron-up' : 'chevron-down'}
        color={C.textMuted}
        size={16}
      />
    </Pressable>
  );
}

function SavedAnalysisRow({ analysis }: { analysis: MovementAnalysis }) {
  const kind = normalizeAnalysisKind(analysis.type, analysis.cameraView);
  const info = ANALYSIS_KIND_INFO[kind] ?? ANALYSIS_KIND_INFO.general;
  const isVideo = analysis.mediaType === 'video';
  const date = new Date(analysis.createdAt).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
  });

  return (
    <MovementRow
      title={info.title}
      subtitle={`${isVideo ? 'Video' : 'Photo'} · ${date}`}
      onPress={() => isVideo
        ? router.push({ pathname: '/(tabs)/movement/video-analysis', params: { id: analysis.id } } as never)
        : router.push({ pathname: '/(tabs)/movement/analysis-detail', params: { analysisId: analysis.id } } as never)
      }
    />
  );
}

// ─── Screen ──────────────────────────────────────────────────────────────────

function MovementIndexScreenContent() {
  useFeatureTour('movement-lab');
  const C = useColors();
  const { videos, addVideo, updateVideo, analyses } = useMovementStore();
  const user = useAuthStore(s => s.user);
  const owner = useAuthStore(s => s.user?.id ?? s.offlineOwnerId);
  const membership = useProAccess('movement-lab');
  const access = useMovementLabWork();
  const [addWork, setAddWork] = useState<MovementLabWork | null>(null);
  const [showAdd,   setShowAdd]   = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analysisPickerOpen, setAnalysisPickerOpen] = useState(false);
  const [allAnalysesOpen, setAllAnalysesOpen] = useState(false);
  const [videoSessionsOpen, setVideoSessionsOpen] = useState(false);
  const sortedAnalyses = useMemo(() => [...analyses].sort((a, b) => b.createdAt - a.createdAt), [analyses]);
  const recentAnalyses = sortedAnalyses.slice(0, RECENT_ANALYSIS_COUNT);
  const earlierAnalyses = sortedAnalyses.slice(RECENT_ANALYSIS_COUNT);
  useEffect(() => {
    setShowAdd(false);
    setAddWork(null);
    setAnalysisPickerOpen(false);
    setAllAnalysesOpen(false);
    setVideoSessionsOpen(false);
  }, [owner]);

  async function openAdd() {
    const work = await access.begin();
    if (!work) return;
    setAddWork(work); setShowAdd(true);
  }

  async function startAnalysis(kind: MovementAnalysisKind) {
    const work = await access.begin();
    if (!work || !access.check(work)) return;
    router.push({ pathname: '/(tabs)/movement/analyze', params: { kind } } as never);
  }

  async function handleAdd(form: AddVideoForm) {
    const work = addWork;
    if (!await access.refresh(work) || !work) return;
    if (!access.check(work)) return;
    // addVideo returns the ID it assigns — capture it so updateVideo targets the right record
    const videoId = addVideo({
      uri:          '',
      title:        form.title,
      date:         form.date,
      analysisType: form.analysisType,
      activity:     form.activity,
      view:         form.view,
      notes:        form.notes || undefined,
    });

    setShowAdd(false);

    if (!form.localUri) return;

    setUploading(true);
    try {
      const { localUri, ext, contentType } = await copyVideoToMovementStorage(form.localUri, videoId, form.fileName);
      if (!await access.refresh(work)) return;

      // Save local URI immediately so video is playable even if cloud upload fails
      if (!access.check(work)) return;
      updateVideo(videoId, { uri: localUri });

      if (!user || user.id !== work.lease.ownerUserId) return;

      const storagePath = `${user.id}/${videoId}.${ext}`;
      try {
        if (!await access.refresh(work)) return;
        await uploadMovementVideo(localUri, storagePath, contentType, work);
        if (!await access.refresh(work)) return;
        if (!access.check(work)) return;
        updateVideo(videoId, { storagePath });
      } catch (uploadError) {
        console.warn('Supabase upload error:', uploadError);
      }
    } catch (err) {
      console.warn('Video upload failed:', err);
    } finally {
      setUploading(false);
    }
  }

  return (
    <View style={[s.root, { backgroundColor: C.bg }]}>
      {uploading && (
        <View style={[s.uploadBanner, { backgroundColor: C.primaryDim }]} accessibilityLiveRegion="polite">
          <ActivityIndicator size="small" color={C.primary} />
          <Text style={[s.helper, { color: C.text }]}>Uploading video…</Text>
        </View>
      )}

      <FeatureTourScrollView style={s.root} contentContainerStyle={s.listContent} showsVerticalScrollIndicator={false}>
        <View style={s.intro}>
          <Text accessibilityRole="header" style={[s.title, { color: C.text }]}>Movement Lab</Text>
          <Text style={[s.introText, { color: C.textMuted }]}>Review your running, cycling, and lifting form.</Text>
        </View>

        <View style={s.capture}>
          <FeatureTourTarget targetId="movement.assessments">
            <Button
              label="Record or import"
              trailingIcon={analysisPickerOpen ? 'chevron-up' : 'chevron-down'}
              expanded={analysisPickerOpen}
              onPress={() => setAnalysisPickerOpen(open => !open)}
            />
          </FeatureTourTarget>
          <FeatureTourTarget targetId="movement.capture">
            <Text style={[s.helper, { color: C.textMuted }]}>Camera setup is included for each movement.</Text>
          </FeatureTourTarget>
          <DisclosureBody open={analysisPickerOpen}>
            <Text accessibilityRole="header" style={[s.pickerHeading, { color: C.text }]}>Choose a movement</Text>
            {ANALYSIS_KINDS.map(kind => (
              <MovementRow
                key={kind}
                title={ANALYSIS_KIND_INFO[kind].title}
                onPress={() => void startAnalysis(kind)}
              />
            ))}
          </DisclosureBody>
          <ProAccessNotice access={membership} title="New Movement Lab work" />
        </View>

        <FeatureTourTarget targetId="movement.results">
          <Text accessibilityRole="header" style={[s.sectionHeading, { color: C.text }]}>Saved analyses</Text>
          {recentAnalyses.length
            ? recentAnalyses.map(analysis => <SavedAnalysisRow key={analysis.id} analysis={analysis} />)
            : <Text style={[s.helper, s.empty, { color: C.textMuted }]}>Your saved analyses will appear here.</Text>
          }
          {earlierAnalyses.length > 0 && (
            <MovementRow
              title={allAnalysesOpen ? 'Hide earlier analyses' : `Show all ${analyses.length} analyses`}
              expanded={allAnalysesOpen}
              onPress={() => setAllAnalysesOpen(open => !open)}
            />
          )}
          <DisclosureBody open={allAnalysesOpen}>
            {earlierAnalyses.map(analysis => <SavedAnalysisRow key={analysis.id} analysis={analysis} />)}
          </DisclosureBody>
        </FeatureTourTarget>

        <View>
          <MovementRow
            title="Running and walking readiness"
            onPress={() => router.push('/(tabs)/movement/readiness' as never)}
          />
          <MovementRow
            title="Video sessions"
            expanded={videoSessionsOpen}
            onPress={() => setVideoSessionsOpen(open => !open)}
          />
          <DisclosureBody open={videoSessionsOpen} style={s.videoSessions}>
            {videos.length === 0 && (
              <Text style={[s.helper, { color: C.textMuted }]}>Save a clip with notes to review later.</Text>
            )}
            {videos.map(video => (
              <MovementRow
                key={video.id}
                title={video.title}
                subtitle={video.date}
                onPress={() => router.push({ pathname: '/(tabs)/movement/[videoId]', params: { videoId: video.id } })}
              />
            ))}
            <Button label="Add video session" variant="secondary" size="sm" onPress={() => void openAdd()} />
          </DisclosureBody>
        </View>
      </FeatureTourScrollView>

      <AddVideoModal
        key={owner ?? 'no-owner'}
        visible={showAdd}
        onClose={() => setShowAdd(false)}
        onAdd={handleAdd}
        uploading={uploading}
        work={addWork}
      />
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  root: { flex: 1 },
  listContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 120, gap: spacing.xl },
  intro: { gap: spacing.xs },
  title: { fontFamily: 'CormorantGaramond_700Bold', fontSize: 34 },
  introText: { fontSize: FontSize.base, lineHeight: 23 },
  capture: { gap: spacing.sm },
  pickerHeading: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, marginVertical: spacing.xs },
  helper: { fontSize: FontSize.sm, lineHeight: 20 },
  sectionHeading: {
    fontFamily: 'CormorantGaramond_700Bold',
    fontSize: 24,
    marginBottom: spacing.sm,
  },
  row: {
    minHeight: 48,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { fontSize: FontSize.base, fontWeight: FontWeight.bold },
  empty: { paddingVertical: spacing.xs },
  videoSessions: { gap: spacing.sm, paddingTop: spacing.sm },
  uploadBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
});

const m = StyleSheet.create({
  root:   { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection:     'row',
    alignItems:        'center',
    justifyContent:    'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop:        spacing.xl,
    paddingBottom:     spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cancel:     { color: colors.textMuted, fontSize: FontSize.base },
  title:      { color: colors.text, fontSize: FontSize.base, fontWeight: FontWeight.bold },
  add:        { color: colors.primary, fontSize: FontSize.base, fontWeight: FontWeight.bold },
  addDisabled:{ opacity: 0.4 },
  body:       { flex: 1 },
  section: {
    padding:           spacing.lg,
    gap:               spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  label: {
    color:         colors.textMuted,
    fontSize:      10,
    fontWeight:    FontWeight.black,
    letterSpacing: 0.6,
  },
  input: {
    backgroundColor: colors.card,
    borderRadius:    Radius.sm,
    borderWidth:     1,
    borderColor:     colors.border,
    color:           colors.text,
    fontSize:        FontSize.base,
    padding:         spacing.md,
  },
  inputMulti: { minHeight: 80 },
  pills:      { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pill: {
    paddingHorizontal: spacing.md,
    paddingVertical:   spacing.xs,
    borderRadius:      20,
    backgroundColor:   colors.border,
  },
  pillActive: {
    backgroundColor: colors.primaryDim,
    borderWidth:     1,
    borderColor:     colors.primary,
  },
  pillTxt:       { color: colors.textDim, fontSize: FontSize.sm },
  pillTxtActive: { color: colors.primary, fontWeight: FontWeight.bold },
  videoPicker: {
    backgroundColor: colors.card,
    borderRadius:    Radius.sm,
    borderWidth:     1,
    borderColor:     colors.border,
    padding:         spacing.md,
  },
  videoPickerEmpty: {
    flexDirection: 'row',
    alignItems:    'center',
    gap:           spacing.sm,
  },
  videoPickerSelected: {
    flexDirection: 'row',
    alignItems:    'center',
    gap:           spacing.sm,
  },
  videoPickerIcon: { fontSize: 20 },
  videoPickerTxt: {
    color:    colors.text,
    fontSize: FontSize.sm,
    flex:     1,
  },
  videoPickerChange: {
    color:      colors.primary,
    fontSize:   FontSize.xs,
    fontWeight: FontWeight.bold,
  },
  uploadRow: {
    flexDirection: 'row',
    alignItems:    'center',
    gap:           spacing.sm,
    marginTop:     spacing.xs,
  },
  uploadTxt: { color: colors.primary, fontSize: FontSize.xs },
  aiNote: {
    margin:          spacing.lg,
    backgroundColor: colors.card,
    borderRadius:    12,
    padding:         spacing.md,
    borderWidth:     1,
    borderColor:     colors.border,
    gap:             spacing.xs,
  },
  aiNoteTitle: { color: colors.primary, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
  aiNoteSub:   { color: colors.textMuted, fontSize: FontSize.xs, lineHeight: 17 },
});

export default function MovementIndexScreen() {
  return <MovementLabCreateGate><MovementIndexScreenContent /></MovementLabCreateGate>;
}
