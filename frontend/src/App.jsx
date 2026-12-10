import {Header} from './components/Header';
import  Footer  from './components/Footer';
import { Outlet } from 'react-router-dom';
import EmailVerificationBanner from './components/auth/EmailVerificationBanner';

function App() {

  return (
    <div className="app-shell">
      <Header/>
      <EmailVerificationBanner/>
      <Outlet/>
      <Footer/>
    </div>
  );
}

export default App;
