import {Header} from './components/Header';
import  Footer  from './components/Footer';
import { Outlet } from 'react-router-dom';
import EmailVerificationBanner from './components/auth/EmailVerificationBanner';
import PrivacyConsentBanner from './components/auth/PrivacyConsentBanner';

function App() {

  return (
    <div className="app-shell">
      <Header/>
      <EmailVerificationBanner/>
      <PrivacyConsentBanner/>
      <Outlet/>
      <Footer/>
    </div>
  );
}

export default App;
