import { useState } from 'react';
import { Container, Flex, Box, Text, TextField, Card, Link as RadixLink } from '@radix-ui/themes';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LockClosedIcon, PersonIcon } from '@radix-ui/react-icons';
import useAuth from '../hooks/useAuth';
import { getApiErrorMessage } from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import FormError from "../components/common/FormError";

const Login = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { login, loginWithGoogle } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [sessionExpired, setSessionExpired] = useState(
    () => sessionStorage.getItem("session-expired") === "1"
  );
  const displayedErrorMessage = errorMessage ||
    (sessionExpired ? t("errors.sessionExpired") : "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const response = await login({ identifier, password });
      sessionStorage.removeItem("session-expired");
      setSessionExpired(false);
      const destination =
        location.state?.from?.pathname ||
        (response?.data?.roles?.includes("staff")
          ? "/staff"
          : response?.data?.roles?.includes("admin")
            ? "/admin"
            : "/");
      navigate(destination, { replace: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, t("errors.invalidCredentials"), t));
    } finally {
      setIsSubmitting(false);
    }
  };

  // T37: Google sign-in is for patients only, so it lands on the home page.
  const handleGoogleCredential = async (credential) => {
    setErrorMessage('');
    try {
      await loginWithGoogle({ credential });
      sessionStorage.removeItem("session-expired");
      setSessionExpired(false);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (error) {
      // T42: no account yet for this Google user; consent is given on sign-up.
      if (error?.response?.data?.data?.code === "CONSENT_REQUIRED") {
        setErrorMessage(t("privacy.googleSignupFirst"));
        return;
      }
      setErrorMessage(getApiErrorMessage(error, t("errors.generic"), t));
    }
  };

  return (
    <Container size="1" py="9">
      <Flex direction="column" align="center" justify="center" style={{ minHeight: '70vh' }}>
        <Card size="4" style={{ width: '100%', maxWidth: '420px' }}>
          <Box p="4">
            <Text size="6" weight="bold" as="h1" style={{ marginBlockEnd: '24px', textAlign: 'center' }}>
              {t('auth.loginTitle')}
            </Text>

            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="4">
                {displayedErrorMessage && (
                  <FormError id="login-error">
                    {displayedErrorMessage}
                  </FormError>
                )}
                <Box>
                  <Text
                    as="label"
                    htmlFor="login-identifier"
                    size="2"
                    weight="medium"
                     style={{ display: 'block', marginBlockEnd: '6px' }}
                  >
                    {t('auth.identifierLabel')}
                  </Text>
                  <TextField.Root 
                    id="login-identifier"
                    type="text"
                    dir="ltr"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    autoComplete="username"
                    aria-describedby={displayedErrorMessage ? "login-error" : undefined}
                    required
                  >
                    <TextField.Slot>
                      <PersonIcon height="16" width="16" />
                    </TextField.Slot>
                  </TextField.Root>
                </Box>

                <Box>
                  <Text
                    as="label"
                    htmlFor="login-password"
                    size="2"
                    weight="medium"
                     style={{ display: 'block', marginBlockEnd: '6px' }}
                  >
                    {t('auth.passwordLabel')}
                  </Text>
                  <TextField.Root 
                    id="login-password"
                    type="password" 
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    aria-describedby={displayedErrorMessage ? "login-error" : undefined}
                    required
                  >
                    <TextField.Slot>
                      <LockClosedIcon height="16" width="16" />
                    </TextField.Slot>
                  </TextField.Root>
                </Box>

                <Flex justify="end">
                  <RadixLink asChild size="2">
                    <Link to="/forgot-password">{t('passwordReset.forgotLink')}</Link>
                  </RadixLink>
                </Flex>

                <LoadingButton
                  type="submit"
                  size="3"
                   style={{ width: '100%', marginBlockStart: '12px' }}
                  loading={isSubmitting}
                >
                  {t('auth.loginButton')}
                </LoadingButton>
              </Flex>
            </form>

            <GoogleSignInButton onCredential={handleGoogleCredential} text="signin_with" />

            <Flex justify="center" mt="5" gap="2">
              <Text size="2" color="gray">{t('auth.noAccount')}</Text>
              <RadixLink asChild size="2">
                <Link to="/register">{t('auth.signupLink')}</Link>
              </RadixLink>
            </Flex>
          </Box>
        </Card>
      </Flex>
    </Container>
  );
};

export default Login;
