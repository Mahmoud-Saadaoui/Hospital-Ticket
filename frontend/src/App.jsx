import {Header} from './components/Header';
import  Footer  from './components/Footer';
import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import LoadingState from './components/common/LoadingState';
import EmailVerificationBanner from './components/auth/EmailVerificationBanner';
import PrivacyConsentBanner from './components/auth/PrivacyConsentBanner';

function App() {

  return (
    <div className="app-shell">
      <Header/>
      <EmailVerificationBanner/>
      <PrivacyConsentBanner/>
      <Suspense fallback={<LoadingState/>}>
        <Outlet/>
      </Suspense>
      <Footer/>
    </div>
  );
}

export default App;
