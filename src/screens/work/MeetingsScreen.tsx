import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Alert, Modal, TextInput, Platform } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../../theme/ThemeContext';
import { useData } from '../../store/DataContext';
import { Card } from '../../components/Card';
import { Screen } from '../../components/Screen';
import { ScreenHeader } from '../../components/ScreenHeader';
import { Ionicons } from '@expo/vector-icons';
import { MeetingType } from '../../store/types';
import { parseTimeToMinutes, combineDateAndTime, dateToTimeString, timeStringToDate, isoToLocalDate } from '../../utils/time';
import { minutesToTimeString } from '../../utils/time';
import { scheduleMeetingReminder } from '../../utils/notifications';
import { todayISO, shiftISODate, toLocalISODate } from '../../utils/date';

function isoAt(offset: number) {
  return shiftISODate(todayISO(), offset);
}

function formatDateShort(iso: string) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateLong(iso: string) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

const MEETING_TYPES: MeetingType[] = [
  'General meeting',
  'Presentation',
  'Follow up',
  'Doubt clarification',
  'Proposal',
  'Demo',
  'Handover',
  'KT',
];

// Hardcoded for v1, per spec.
const AUTO_END_OFFSET_MINUTES = 30;

export function MeetingsScreen() {
  const { colors } = useTheme();
  const nav = useNavigation<any>();
  const { meetings, projects, deleteMeeting, addMeeting, setMeetingNotificationId, addTimelineEntry } = useData();
  const [selected, setSelected] = useState(isoAt(0));
  const [filter, setFilter] = useState<'All' | 'Teams' | 'Manual'>('All');
  const [addOpen, setAddOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(isoAt(0));
  const [startTime, setStartTime] = useState('9:00 AM');
  const [endTime, setEndTime] = useState('9:30 AM');
  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [meetingType, setMeetingType] = useState<MeetingType>('General meeting');
  const [updateTimeline, setUpdateTimeline] = useState(false);

  // Tracks whether the user has manually edited the end time, so a later start-time
  // change never silently overwrites it.
  const [isEndManuallySet, setIsEndManuallySet] = useState(false);
  // The last value we auto-filled into endTime. If endTime still equals this, it's safe
  // to auto-update it again when start time changes.
  const [lastAutoEnd, setLastAutoEnd] = useState<string | null>('9:30 AM');

  const [dateError, setDateError] = useState<string | null>(null);
  const [endError, setEndError] = useState<string | null>(null);

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const confirmDeleteMeeting = (id: string, title: string) => {
    Alert.alert('Delete meeting?', `"${title}" will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMeeting(id) },
    ]);
  };

  const resetForm = () => {
    setTitle('');
    setMeetingDate(selected);
    setStartTime('9:00 AM');
    setEndTime('9:30 AM');
    setProjectId(undefined);
    setMeetingType('General meeting');
    setUpdateTimeline(false);
    setIsEndManuallySet(false);
    setLastAutoEnd('9:30 AM');
    setDateError(null);
    setEndError(null);
    setShowDatePicker(false);
    setShowStartPicker(false);
    setShowEndPicker(false);
  };

  const openAdd = () => {
    setMeetingDate(selected);
    setAddOpen(true);
  };

  const handleDateChange = (event: DateTimePickerEvent, date?: Date) => {
    setShowDatePicker(false);
    if (event.type === 'dismissed' || !date) return;
    setMeetingDate(toLocalISODate(date));
    setDateError(null);
  };

  const applyStartTime = (newStart: string) => {
    setStartTime(newStart);
    // Auto-fill end time to start + 30min, but only if the user hasn't manually
    // edited end, and end is still empty or still holds the value we last auto-set.
    if (!isEndManuallySet && (endTime.trim() === '' || endTime === lastAutoEnd)) {
      const startMin = parseTimeToMinutes(newStart);
      if (startMin !== null) {
        const newEnd = minutesToTimeString(startMin + AUTO_END_OFFSET_MINUTES);
        setEndTime(newEnd);
        setLastAutoEnd(newEnd);
      }
    }
    setEndError(null);
  };

  const applyEndTime = (newEnd: string) => {
    setEndTime(newEnd);
    setIsEndManuallySet(true);
    setEndError(null);
  };

  const handleStartTimeChange = (event: DateTimePickerEvent, date?: Date) => {
    setShowStartPicker(false);
    if (event.type === 'dismissed' || !date) return;
    applyStartTime(dateToTimeString(date));
  };

  const handleEndTimeChange = (event: DateTimePickerEvent, date?: Date) => {
    setShowEndPicker(false);
    if (event.type === 'dismissed' || !date) return;
    applyEndTime(dateToTimeString(date));
  };

  const startMinutesForSave = parseTimeToMinutes(startTime);
  const endMinutesForSave = parseTimeToMinutes(endTime);
  const isDateValid = /^\d{4}-\d{2}-\d{2}$/.test(meetingDate);
  const saveDisabled = !title.trim() || !isDateValid || startMinutesForSave === null || endMinutesForSave === null;

  const saveMeeting = async () => {
    if (!title.trim()) {
      Alert.alert('Add a title', 'What is this meeting about?');
      return;
    }
    if (!isDateValid) {
      setDateError('Pick a valid date.');
      return;
    }
    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);
    if (startMin === null || endMin === null) {
      setEndError('Pick valid start and end times.');
      return;
    }
    if (endMin <= startMin) {
      setEndError('End time must be after start time');
      setShowEndPicker(true);
      return;
    }
    setDateError(null);
    setEndError(null);

    const id = addMeeting({
      title: title.trim(),
      date: meetingDate,
      startTime,
      endTime,
      source: 'Manual',
      projectId,
      meetingType,
    });

    if (projectId && updateTimeline) {
      addTimelineEntry(projectId, {
        date: meetingDate,
        meetingId: id,
        meetingType,
        meetingTitle: title.trim(),
      });
    }

    const startDate = combineDateAndTime(meetingDate, startTime);
    if (startDate) {
      const notifId = await scheduleMeetingReminder(title.trim(), startDate, 10);
      if (notifId) setMeetingNotificationId(id, notifId);
    }

    setAddOpen(false);
    resetForm();
  };

  const days = Array.from({ length: 7 }, (_, i) => isoAt(i - 2));

  const dayMeetings = meetings
    .filter((m) => m.date === selected)
    .filter((m) => filter === 'All' || m.source === filter)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const countFor = (iso: string) => meetings.filter((m) => m.date === iso).length;

  return (
    <Screen>
      <ScreenHeader
        title="Meetings"
        right={
          <TouchableOpacity
            onPress={openAdd}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="add" size={18} color={colors.accentOn} />
          </TouchableOpacity>
        }
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginTop: 10, flexGrow: 0, flexShrink: 0, maxHeight: 74 }}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
      >
        {days.map((iso) => {
          const active = iso === selected;
          const d = new Date(iso);
          const count = countFor(iso);
          return (
            <TouchableOpacity key={iso} onPress={() => setSelected(iso)}>
              <View
                style={{
                  width: 48,
                  height: 64,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  backgroundColor: active ? colors.accent : colors.pill,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '600', opacity: 0.75, color: active ? colors.accentOn : '#FFFFFF' }}>
                  {DOW[d.getDay()]}
                </Text>
                <Text style={{ fontSize: 16, fontWeight: '700', color: active ? colors.accentOn : '#FFFFFF' }}>
                  {d.getDate()}
                </Text>
                {count > 0 && (
                  <View
                    style={{
                      position: 'absolute',
                      top: -4,
                      right: -4,
                      minWidth: 13,
                      height: 13,
                      borderRadius: 7,
                      paddingHorizontal: 2,
                      backgroundColor: active ? colors.accentOn : colors.accent,
                      borderWidth: 1.5,
                      borderColor: colors.bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ fontSize: 7, fontWeight: '700', color: active ? colors.accent : colors.accentOn }}>
                      {count}
                    </Text>
                  </View>
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 8, flexGrow: 0, flexShrink: 0 }}>
        {(['All', 'Teams', 'Manual'] as const).map((f) => (
          <TouchableOpacity key={f} onPress={() => setFilter(f)}>
            <View
              style={{
                paddingVertical: 6,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: filter === f ? colors.accent : colors.surface,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '600', color: filter === f ? colors.accentOn : colors.sub }}>
                {f}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {dayMeetings.length === 0 && <Text style={{ color: colors.subOnBg }}>No meetings on this day.</Text>}
        <View style={{ gap: 12 }}>
          {dayMeetings.map((m) => (
            <TouchableOpacity
              key={m.id}
              onPress={() => nav.navigate('MeetingNotes', { id: m.id })}
              onLongPress={() => confirmDeleteMeeting(m.id, m.title)}
            >
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>
                    {m.startTime} – {m.endTime}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: colors.accentSoft }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: colors.text }}>{formatDateShort(m.date)}</Text>
                    </View>
                    <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 999, backgroundColor: colors.hairline }}>
                      <Text style={{ fontSize: 10, fontWeight: '600', color: colors.sub }}>{m.source}</Text>
                    </View>
                  </View>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text, marginTop: 6 }}>{m.title}</Text>
              </Card>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Modal visible={addOpen} animationType="slide" transparent onRequestClose={() => setAddOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
          <ScrollView
            style={{ maxHeight: '88%' }}
            contentContainerStyle={{ backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36 }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: colors.textOnBg }}>Add meeting</Text>
              <TouchableOpacity onPress={() => { setAddOpen(false); resetForm(); }}>
                <Ionicons name="close" size={22} color={colors.textOnBg} />
              </TouchableOpacity>
            </View>

            <Text style={{ fontSize: 12, color: colors.subOnBg, fontWeight: '600', marginBottom: 6 }}>Title</Text>
            <Card style={{ marginBottom: 14 }}>
              <TextInput value={title} onChangeText={setTitle} placeholder="Design review" placeholderTextColor={colors.sub} style={{ fontSize: 14, color: colors.text }} />
            </Card>

            <Text style={{ fontSize: 12, color: colors.subOnBg, fontWeight: '600', marginBottom: 8 }}>Date</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <TouchableOpacity onPress={() => { setMeetingDate(isoAt(0)); setDateError(null); }}>
                <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: meetingDate === isoAt(0) ? colors.accent : colors.surface }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: meetingDate === isoAt(0) ? colors.accentOn : colors.sub }}>Today</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setMeetingDate(isoAt(1)); setDateError(null); }}>
                <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: meetingDate === isoAt(1) ? colors.accent : colors.surface }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: meetingDate === isoAt(1) ? colors.accentOn : colors.sub }}>Tomorrow</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setMeetingDate(isoAt(7)); setDateError(null); }}>
                <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: meetingDate === isoAt(7) ? colors.accent : colors.surface }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: meetingDate === isoAt(7) ? colors.accentOn : colors.sub }}>+1 week</Text>
                </View>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={() => setShowDatePicker(true)}
              accessibilityRole="button"
              accessibilityLabel="Pick meeting date"
              style={{ marginBottom: dateError ? 6 : 14 }}
            >
              <Card style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 14, color: isDateValid ? colors.text : colors.sub }}>
                  {isDateValid ? formatDateLong(meetingDate) : 'Select a date'}
                </Text>
                <Ionicons name="calendar-outline" size={18} color={colors.sub} />
              </Card>
            </TouchableOpacity>
            {dateError && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 }}>
                <Ionicons name="alert-circle" size={14} color={colors.danger} />
                <Text style={{ fontSize: 12, color: colors.danger }}>{dateError}</Text>
              </View>
            )}
            {showDatePicker && (
              <DateTimePicker
                value={isDateValid ? isoToLocalDate(meetingDate) : new Date()}
                mode="date"
                display={Platform.OS === 'ios' ? 'inline' : 'calendar'}
                onChange={handleDateChange}
              />
            )}

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, color: colors.subOnBg, fontWeight: '600', marginBottom: 6 }}>Start</Text>
                <TouchableOpacity
                  onPress={() => setShowStartPicker(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Pick start time"
                >
                  <Card style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 14, color: colors.text }}>{startTime}</Text>
                    <Ionicons name="time-outline" size={16} color={colors.sub} />
                  </Card>
                </TouchableOpacity>
                {showStartPicker && (
                  <DateTimePicker
                    value={timeStringToDate(startTime) ?? new Date()}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'spinner' : 'clock'}
                    onChange={handleStartTimeChange}
                  />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, color: colors.subOnBg, fontWeight: '600', marginBottom: 6 }}>End</Text>
                <TouchableOpacity
                  onPress={() => setShowEndPicker(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Pick end time"
                >
                  <Card style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 14, color: colors.text }}>{endTime}</Text>
                    <Ionicons name="time-outline" size={16} color={colors.sub} />
                  </Card>
                </TouchableOpacity>
                {endError && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <Ionicons name="alert-circle" size={14} color={colors.danger} />
                    <Text style={{ fontSize: 12, color: colors.danger }}>{endError}</Text>
                  </View>
                )}
                {showEndPicker && (
                  <DateTimePicker
                    value={timeStringToDate(endTime) ?? new Date()}
                    mode="time"
                    display={Platform.OS === 'ios' ? 'spinner' : 'clock'}
                    onChange={handleEndTimeChange}
                  />
                )}
              </View>
            </View>

            <Text style={{ fontSize: 12, color: colors.subOnBg, fontWeight: '600', marginBottom: 8 }}>Meeting type</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
              {MEETING_TYPES.map((t) => (
                <TouchableOpacity key={t} onPress={() => setMeetingType(t)}>
                  <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: meetingType === t ? colors.accent : colors.surface }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: meetingType === t ? colors.accentOn : colors.sub }}>{t}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {projects.length > 0 && (
              <>
                <Text style={{ fontSize: 12, color: colors.subOnBg, fontWeight: '600', marginBottom: 8 }}>Link to a project (optional)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }} contentContainerStyle={{ gap: 8 }}>
                  <TouchableOpacity onPress={() => setProjectId(undefined)}>
                    <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: !projectId ? colors.accent : colors.surface }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: !projectId ? colors.accentOn : colors.sub }}>None</Text>
                    </View>
                  </TouchableOpacity>
                  {projects.map((p) => (
                    <TouchableOpacity key={p.id} onPress={() => setProjectId(p.id)}>
                      <View style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: projectId === p.id ? colors.accent : colors.surface }}>
                        <Text style={{ fontSize: 13, fontWeight: '600', color: projectId === p.id ? colors.accentOn : colors.sub }}>{p.name}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </>
            )}

            {projectId && (
              <TouchableOpacity onPress={() => setUpdateTimeline((v) => !v)}>
                <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                  <Ionicons name={updateTimeline ? 'checkbox' : 'square-outline'} size={20} color={updateTimeline ? colors.accent : colors.sub} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, color: colors.text }}>Add to project timeline</Text>
                    <Text style={{ fontSize: 11, color: colors.sub, marginTop: 2 }}>
                      Logs this meeting on the project&apos;s timeline — doesn&apos;t change its status.
                    </Text>
                  </View>
                </Card>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              onPress={saveMeeting}
              disabled={saveDisabled}
              style={{
                backgroundColor: colors.accent,
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: 'center',
                opacity: saveDisabled ? 0.5 : 1,
              }}
            >
              <Text style={{ color: colors.accentOn, fontWeight: '700', fontSize: 14 }}>Save meeting</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: 11, color: colors.sub, marginTop: 10, textAlign: 'center' }}>
              You&apos;ll get a reminder 10 minutes before it starts.
            </Text>
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}
