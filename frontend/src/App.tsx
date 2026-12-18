import { Component, type ErrorInfo, type ReactNode, useState, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import DashboardStudent from './screens/DashboardStudent';
import DashboardTeacher from './screens/DashboardTeacher';
import DashboardAdmin from './screens/DashboardAdmin';
import DashboardGuest from './screens/DashboardGuest';

import Exams from './screens/Exams';

import Auth from './screens/Auth';
import LandingPage from './screens/LandingPage';
import Kanji from './screens/Kanji';
import Grammar from './screens/Grammar';
import ReadingScreen from './screens/reading/ReadingScreen';
import Translation from './screens/Translation';
import OnboardingScreen from './screens/OnboardingScreen';
import Pricing from './screens/Pricing';
import WalletScreen from './screens/payment/WalletScreen';
import PaymentResultScreen from './screens/payment/PaymentResultScreen';
import BeginnerCourseHub from './screens/BeginnerCourseHub';
import CoursesScreen from './screens/courses/CoursesScreen';
import MeetScreen, { parseMeetRoomCodeFromHash } from './screens/meet/MeetScreen';

import SenseiChat from './screens/SenseiChat';
import FloatingSenseiButton from './components/FloatingSenseiButton';
import OAuthPopup from './screens/OAuthPopup';
import { useAuthStore } from './store/useAuthStore';
import { isBeginnerGraduated } from './utils/beginnerProgressManager';
import gsap from 'gsap';

export type ScreenType = 'dashboard' | 'social' | 'courses' | 'meet' | 'kanji' | 'grammar' | 'reading' | 'exams' | 'translation' | 'sensei' | 'pricing' | 'wallet' | 'payment-result' | 'beginner';

const VALID_SCREENS: ReadonlySet<string> = new Set<ScreenType>([
  'dashboard', 'social', 'courses', 'meet', 'kanji', 'grammar', 'reading', 'exams', 'translation', 'sensei', 'pricing', 'wallet', 'payment-result', 'beginner',
]);

function parseScreenFromHash(hash: string): ScreenType | null {
  if (!hash || hash.includes('access_token=') || hash.includes('id_token=') || hash.includes('oauth')) {
    return null;
  }
  const clean = hash.replace(/^#\/?/, '').split(/[?#]/)[0];
  const root = clean.split('/')[0]?.toLowerCase();
  if (root && VALID_SCREENS.has(root)) {
    return root as ScreenType;
  }
  return null;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: '' };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Đã xảy ra lỗi hiển thị.' };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Root render error:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-surface flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface-container-lowest border border-outline-variant/60 rounded-2xl p-6 text-center space-y-4 shadow-lg">
            <h2 className="text-lg font-extrabold text-on-surface">Trang gặp sự cố hiển thị</h2>
            <p className="text-xs text-on-surface-variant break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer hover:opacity-90"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const [currentScreen, setCurrentScreen] = useState<ScreenType>(() => {
    return parseScreenFromHash(window.location.hash) ?? 'dashboard';
  });
  const [activeMeetRoomCode, setActiveMeetRoomCode] = useState<string | null>(() =>
    parseMeetRoomCodeFromHash(window.location.hash)
  );
  const [showAuth, setShowAuth] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [quickAsk, setQuickAsk] = useState<{ id: number; context: string; prompt?: string } | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  const { isAuthenticated, user, fetchMe } = useAuthStore();

  // Điều hướng đồng bộ với Browser History (#/<screen>) để nút Back/Forward trên chuột & trình duyệt hoạt động mượt
  const navigateTo = (screen: ScreenType) => {
    setCurrentScreen(screen);
    setActiveMeetRoomCode(null);
    const targetHash = `#/${screen}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  };

  const isGraduated = isBeginnerGraduated();
  const normalizedRole = (user?.role || '').toLowerCase();
  const isAdmin = normalizedRole === 'admin' || normalizedRole === 'system';
  const isStaff = isAdmin || normalizedRole === 'teacher';
  const rawLevel = (user?.jlptLevel || localStorage.getItem('nippon_user_level') || 'STARTER').toUpperCase();
  const isStarter = !isStaff && rawLevel === 'STARTER' && !isGraduated;

  // Route guard: Ẩn các module học viên (Kho Hán tự, Ngữ pháp, Đề JLPT, Nhập môn) khỏi Admin;
  // đồng thời chặn học viên Nhập Môn nhảy vào module N5 đang khóa.
  useEffect(() => {
    if (isAdmin && ['beginner', 'kanji', 'grammar', 'exams'].includes(currentScreen)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentScreen('dashboard');
      window.history.replaceState(null, '', '#/dashboard');
    } else if (isStarter && ['kanji', 'grammar', 'reading', 'exams'].includes(currentScreen)) {
      setCurrentScreen('beginner');
      window.history.replaceState(null, '', '#/beginner');
    }
  }, [isAdmin, isStarter, currentScreen]);

  // Configure GSAP globally for prefers-reduced-motion
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleMotionChange = (e: MediaQueryListEvent | MediaQueryList) => {
      if (e.matches) {
        gsap.globalTimeline.timeScale(100);
      } else {
        gsap.globalTimeline.timeScale(1);
      }
    };

    handleMotionChange(mediaQuery);

    if (mediaQuery.addEventListener) {
      mediaQuery.addEventListener('change', handleMotionChange);
      return () => mediaQuery.removeEventListener('change', handleMotionChange);
    } else {
      mediaQuery.addListener(handleMotionChange);
      return () => mediaQuery.removeListener(handleMotionChange);
    }
  }, []);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  // Support browser's back/forward buttons & mouse Back/Forward (hash history navigation)
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      if (hash.includes('access_token=') || hash.includes('id_token=') || hash.includes('oauth')) {
        return;
      }
      if (hash === '#/auth' || hash === '#auth') {
        setShowAuth(true);
        return;
      }
      setShowAuth(false);
      const parsed = parseScreenFromHash(hash);
      setActiveMeetRoomCode(parseMeetRoomCodeFromHash(hash));
      if (parsed) {
        setCurrentScreen(parsed);
      } else if (!hash || hash === '#' || hash === '#/') {
        setCurrentScreen('dashboard');
      }
    };

    handleHashChange();

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  // Sau khi đã đăng nhập, nếu URL vẫn còn trống hoặc #/auth thì thay thế (replaceState) thành #/dashboard để Back không quay lại trang login
  useEffect(() => {
    if (!isAuthenticated) return;
    const hash = window.location.hash;
    if (!hash || hash === '#' || hash === '#/' || hash === '#/auth' || hash === '#auth') {
      window.history.replaceState(null, '', `#/${currentScreen}`);
    }
  }, [isAuthenticated, currentScreen]);

  useEffect(() => {
    if (mainRef.current) {
      gsap.fromTo(mainRef.current,
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', overwrite: 'auto', clearProps: 'transform' }
      );
    }
  }, [currentScreen, user?.onboardingCompleted]);

  // Helper function to decode JWT payload from Google id_token
  const parseJwt = (token: string) => {
    try {
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(jsonPayload);
    } catch {
      return null;
    }
  };

  // Handle OAuth2 Redirect / Popup callback in App.tsx
  useEffect(() => {
    const hash = window.location.hash || window.location.href;
    if (hash.includes('access_token=') || hash.includes('id_token=')) {
      const fragment = hash.includes('#') ? hash.substring(hash.indexOf('#') + 1) : hash;
      const params = new URLSearchParams(fragment.replace(/^.*\?/, ''));
      const idToken = params.get('id_token') || '';
      const accessToken = params.get('access_token') || idToken;

      const isFacebook = accessToken.startsWith('EAA') || hash.includes('data_access_expiration_time') || hash.includes('facebook');

      if (isFacebook) {
        // Fetch real user profile from Facebook Graph API
        fetch(`https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${accessToken}`)
          .then((res) => res.json())
          .then((fbUser) => {
            const email = fbUser.email || `fb.${fbUser.id}@facebook.com`;
            const fullName = fbUser.name || 'Facebook User';
            const avatarUrl = fbUser.picture?.data?.url;

            const payload = {
              provider: 'FACEBOOK' as const,
              idToken: accessToken,
              email,
              fullName,
              avatarUrl,
            };

            if (window.opener && !window.opener.closed) {
              window.opener.postMessage({ type: 'OAUTH_SUCCESS', payload }, '*');
              setTimeout(() => {
                window.close();
              }, 100);
            }
          })
          .catch(() => {
            const fallbackPayload = {
              provider: 'FACEBOOK' as const,
              idToken: accessToken,
              email: 'facebook.user@gmail.com',
              fullName: 'Facebook User',
            };
            if (window.opener && !window.opener.closed) {
              window.opener.postMessage({ type: 'OAUTH_SUCCESS', payload: fallbackPayload }, '*');
              setTimeout(() => {
                window.close();
              }, 100);
            }
          });
      } else {
        // Google OAuth JWT id_token
        const decoded = idToken ? parseJwt(idToken) : (accessToken ? parseJwt(accessToken) : null);
        const email = decoded?.email || 'google.user@gmail.com';
        const fullName = decoded?.name || decoded?.given_name || email.split('@')[0];
        const avatarUrl = decoded?.picture || undefined;

        const payload = {
          provider: 'GOOGLE' as const,
          idToken: accessToken,
          email,
          fullName,
          avatarUrl,
        };

        if (window.opener && !window.opener.closed) {
          window.opener.postMessage({ type: 'OAUTH_SUCCESS', payload }, '*');
          setTimeout(() => {
            window.close();
          }, 100);
        }
      }
    }
  }, []);

  // Standalone OAuth2 Popup Window (Google / Facebook)
  useEffect(() => {
    const onAskSensei = (e: Event) => {
      const detail = (e as CustomEvent<{ context?: string; prompt?: string }>).detail;
      if (!detail?.prompt) return;
      setQuickAsk({
        id: Date.now(),
        context: detail.context || 'Social Dashboard',
        prompt: detail.prompt,
      });
      navigateTo('sensei');
    };
    window.addEventListener('nippon:ask-sensei', onAskSensei);
    return () => window.removeEventListener('nippon:ask-sensei', onAskSensei);
  }, []);

  if (window.location.hash.includes('oauth/popup') || window.location.hash.includes('oauth-popup')) {
    return <OAuthPopup />;
  }

  // OAuth2 Token Redirect Loading State (inside popup)
  if (window.location.hash.includes('access_token=') || window.location.hash.includes('id_token=')) {
    return (
      <div className="min-h-screen bg-surface-container-lowest flex flex-col items-center justify-center p-6 text-center">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4" />
        <h3 className="text-lg font-bold text-on-surface mb-1">Đang hoàn tất xác thực...</h3>
        <p className="text-xs text-on-surface-variant">Cửa sổ này sẽ tự động đóng trong giây lát.</p>
      </div>
    );
  }

  // Guest flow: Landing Page → Auth Screen → Onboarding (if new) → Dashboard
  if (!isAuthenticated) {
    if (showAuth) {
      return (
        <Auth
          onAuthSuccess={() => {
            window.history.replaceState(null, '', '#/dashboard');
            setShowAuth(false);
            setCurrentScreen('dashboard');
          }}
          onBack={() => {
            window.location.hash = '';
          }}
        />
      );
    }
    return <LandingPage onNavigateAuth={() => { window.location.hash = '#/auth'; }} />;
  }

  // Onboarding flow: New student who hasn't completed onboarding yet
  if (isAuthenticated && user && !isStaff && user.onboardingCompleted === false) {
    return (
      <OnboardingScreen
        onDone={() => {
          fetchMe();
          navigateTo('dashboard');
        }}
      />
    );
  }


  // Toàn màn hình Google Meet Studio khi đang ở trong 1 phòng học cụ thể (#/meet/{roomCode})
  if (currentScreen === 'meet' && activeMeetRoomCode) {
    return <MeetScreen />;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-surface font-sans">
      <Sidebar
        currentScreen={currentScreen}
        onNavigate={navigateTo}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <div className="flex flex-col flex-1 min-w-0">
        <TopBar
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          onNavigate={navigateTo}
        />
        <main ref={mainRef} className="flex-1 overflow-y-auto">
          {currentScreen === 'dashboard' && user?.role === 'teacher' && (
            <DashboardTeacher username={user?.username} />
          )}
          {currentScreen === 'dashboard' && (user?.role === 'system' || user?.role === 'admin') && (
            <DashboardAdmin username={user?.username} />
          )}
          {currentScreen === 'dashboard' && user?.role === 'guest' && (
            <DashboardGuest />
          )}
          {currentScreen === 'dashboard' && (!user?.role || user?.role === 'student') && (
            <DashboardStudent
              onStartStudy={() => navigateTo(isStarter ? 'beginner' : 'kanji')}
              onOpenBeginnerCourse={() => navigateTo('beginner')}
              onNavigate={navigateTo}
              username={user?.username}
            />
          )}

          {currentScreen === 'social' && (
            <DashboardStudent
              onStartStudy={() => navigateTo('courses')}
              onOpenBeginnerCourse={() => navigateTo('courses')}
              onNavigate={navigateTo}
              username={user?.username}
            />
          )}
          {currentScreen === 'courses' && <CoursesScreen onNavigate={navigateTo} />}
          {currentScreen === 'meet' && <MeetScreen />}
          {!isAdmin && currentScreen === 'exams' && <Exams />}
          {!isAdmin && currentScreen === 'kanji' && <Kanji />}
          {!isAdmin && currentScreen === 'grammar' && <Grammar />}
          {currentScreen === 'reading' && <ReadingScreen onNavigate={navigateTo} />}
          {currentScreen === 'translation' && <Translation />}
          {currentScreen === 'sensei' && (
            <SenseiChat
              quickAsk={quickAsk}
              onConsumeQuickAsk={() => setQuickAsk(null)}
            />
          )}
          {currentScreen === 'pricing' && <Pricing />}
          {currentScreen === 'wallet' && <WalletScreen onNavigate={navigateTo} />}
          {currentScreen === 'payment-result' && <PaymentResultScreen onNavigate={navigateTo} />}
          {!isAdmin && currentScreen === 'beginner' && <BeginnerCourseHub />}

        </main>
        <FloatingSenseiButton
          currentScreen={currentScreen}
          onAskSensei={(ctx, q) => {
            setQuickAsk({ id: Date.now(), context: ctx, prompt: q });
            navigateTo('sensei');
          }}
        />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <RootErrorBoundary>
      <AppContent />
    </RootErrorBoundary>
  );
}
