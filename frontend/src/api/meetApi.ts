import axiosClient from './axiosClient';

export interface MeetingRoom {
  id: number;
  roomCode: string;
  title: string;
  classroomId?: number | null;
  classroomName?: string | null;
  scheduleId?: number | null;
  hostId: number;
  hostName: string;
  accessMode: 'CLASS_ONLY' | 'AUTHENTICATED' | string;
  hasPasscode: boolean;
  status: 'SCHEDULED' | 'LIVE' | 'ENDED' | string;
  activeParticipants: number;
  isHost: boolean;
  startedAt?: string | null;
  endedAt?: string | null;
  createdAt?: string | null;
}

export interface CreateMeetingRoomPayload {
  title: string;
  classroomId?: number | null;
  scheduleId?: number | null;
  accessMode?: 'CLASS_ONLY' | 'AUTHENTICATED';
  passcode?: string;
  setAsClassroomDefault?: boolean;
}

export interface JoinTokenResponse {
  ticket: string;
  wsPath: string;
  userId: number;
  fullName: string;
  avatarUrl?: string | null;
  isHost: boolean;
  room: MeetingRoom;
}

export interface AttendanceRow {
  userId: number;
  fullName: string;
  email: string;
  roleInRoom: string;
  joinedAt?: string | null;
  leftAt?: string | null;
  durationSeconds: number;
  attendanceStatus: 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT' | string;
}

export interface MeetingChatMessage {
  id: number;
  senderId: number;
  senderName: string;
  isHost: boolean;
  content: string;
  createdAt: string;
}

function unwrap<T>(res: any): T {
  if (res && typeof res === 'object' && 'data' in res) {
    return res.data as T;
  }
  return res as T;
}

export const meetApi = {
  async createRoom(payload: CreateMeetingRoomPayload): Promise<MeetingRoom> {
    const res = await axiosClient.post('/meet/rooms', payload);
    return unwrap<MeetingRoom>(res);
  },

  async listRooms(): Promise<MeetingRoom[]> {
    const res = await axiosClient.get('/meet/rooms');
    return unwrap<MeetingRoom[]>(res) ?? [];
  },

  async getRoomInfo(roomCode: string): Promise<MeetingRoom> {
    const res = await axiosClient.get(`/meet/rooms/${encodeURIComponent(roomCode)}`);
    return unwrap<MeetingRoom>(res);
  },

  async issueJoinToken(roomCode: string, passcode?: string): Promise<JoinTokenResponse> {
    const res = await axiosClient.post(`/meet/rooms/${encodeURIComponent(roomCode)}/join-token`, {
      passcode: passcode || undefined,
    });
    return unwrap<JoinTokenResponse>(res);
  },

  async endRoom(roomCode: string): Promise<void> {
    await axiosClient.post(`/meet/rooms/${encodeURIComponent(roomCode)}/end`);
  },

  async getRecentChat(roomCode: string): Promise<MeetingChatMessage[]> {
    const res = await axiosClient.get(`/meet/rooms/${encodeURIComponent(roomCode)}/chat`);
    return unwrap<MeetingChatMessage[]>(res) ?? [];
  },

  async getAttendance(roomCode: string): Promise<AttendanceRow[]> {
    const res = await axiosClient.get(`/meet/rooms/${encodeURIComponent(roomCode)}/attendance`);
    return unwrap<AttendanceRow[]>(res) ?? [];
  },

  async updateAttendance(roomCode: string, userId: number, attendanceStatus: string): Promise<AttendanceRow[]> {
    const res = await axiosClient.put(
      `/meet/rooms/${encodeURIComponent(roomCode)}/attendance/${userId}`,
      { attendanceStatus }
    );
    return unwrap<AttendanceRow[]>(res) ?? [];
  },

  async downloadAttendanceCsv(roomCode: string): Promise<void> {
    const res = await axiosClient.get(`/meet/rooms/${encodeURIComponent(roomCode)}/attendance/csv`, {
      responseType: 'blob',
    });
    const blob = new Blob([res as any], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${roomCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },
};
