import { useEffect, useState } from 'react';
import MeetHubScreen from './MeetHubScreen';
import MeetRoomScreen from './MeetRoomScreen';

export function parseMeetRoomCodeFromHash(hash: string): string | null {
  const match = /^#\/meet\/([a-zA-Z0-9_-]{4,64})/i.exec(hash.trim());
  return match ? match[1] : null;
}

export default function MeetScreen() {
  const [roomCode, setRoomCode] = useState<string | null>(() =>
    parseMeetRoomCodeFromHash(window.location.hash)
  );

  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.toLowerCase().startsWith('#/meet')) {
        setRoomCode(parseMeetRoomCodeFromHash(window.location.hash));
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const handleEnterRoom = (code: string) => {
    setRoomCode(code);
    const target = `#/meet/${code}`;
    if (window.location.hash !== target) {
      window.location.hash = target;
    }
  };

  const handleExit = () => {
    setRoomCode(null);
    window.location.hash = '#/meet';
  };

  if (roomCode) {
    return <MeetRoomScreen key={roomCode} roomCode={roomCode} onExit={handleExit} />;
  }

  return <MeetHubScreen onEnterRoom={handleEnterRoom} />;
}
