import { useState } from 'react';
import { Container, Flex, Box, Text, TextField, Card, Checkbox, Link as RadixLink } from '@radix-ui/themes';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PersonIcon, EnvelopeClosedIcon, LockClosedIcon } from '@radix-ui/react-icons';
import useAuth from '../hooks/useAuth';
import { getApiErrorMessage } from "../utils/apiError";
import LoadingButton from "../components/common/LoadingButton";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import FormError from "../components/common/FormError";

const Register = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { register, loginWithGoogle } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  // T42: explicit consent, required by the API for both sign-up paths.
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    if (!acceptPrivacy) {
      setErrorMessage(t('errors.consentRequired'));
      return;
    }
    setIsSubmitting(true);

    try {
      await register({ name, email, phone, password, locale: i18n.resolvedLanguage, acceptPrivacy });
      navigate('/', { replace: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, t("errors.generic"), t));
    } finally {
      setIsSubmitting(false);
    }
  };

  // T37: a Google account is already verified, so no email step follows.
  const handleGoogleCredential = async (credential) => {
    setErrorMessage('');
    if (!acceptPrivacy) {
      setErrorMessage(t('errors.consentRequired'));
      return;
    }
    try {
      await loginWithGoogle({ credential, acceptPrivacy });
      navigate('/', { replace: true });
    } catch (error) {
      setErrorMessage(getApiErrorMessage(error, t("errors.generic"), t));
    }
  };

  return (
    <Container size="1" py="9">
      <Flex direction="column" align="center" justify="center" style={{ minHeight: '70vh' }}>
        <Card size="4" style={{ width: '100%', maxWidth: '420px' }}>
          <Box p="4">
            <Text size="6" weight="bold" as="h1" style={{ marginBlockEnd: '24px', textAlign: 'center' }}>
              {t('auth.registerTitle')}
            </Text>

            <form onSubmit={handleSubmit}>
              <Flex direction="column" gap="4">
                {errorMessage && (
                  <FormError>
                    {errorMessage}
                  </FormError>
                )}
                <Box>
                  <Text
                    as="label"
                    htmlFor="register-name"
                    size="2"
                    weight="medium"
                     style={{ display: 'block', marginBlockEnd: '6px' }}
                  >
                    {t('auth.nameLabel')}
                  </Text>
                  <TextField.Root 
                    id="register-name"
                    type="text" 
                    placeholder="John Doe"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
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
                    htmlFor="register-phone"
                    size="2"
                    weight="medium"
                     style={{ display: 'block', marginBlockEnd: '6px' }}
                  >
                    {t('auth.phoneLabel')}
                  </Text>
                  <TextField.Root
                    id="register-phone"
                    type="tel"
                    placeholder="+216 00 000 000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                    required
                  />
                </Box>

                <Box>
                  <Text
                    as="label"
                    htmlFor="register-email"
                    size="2"
                    weight="medium"
                     style={{ display: 'block', marginBlockEnd: '6px' }}
                  >
                    {t('auth.emailLabel')}
                  </Text>
                  <TextField.Root 
                    id="register-email"
                    type="email" 
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  >
                    <TextField.Slot>
                      <EnvelopeClosedIcon height="16" width="16" />
                    </TextField.Slot>
                  </TextField.Root>
                </Box>

                <Box>
                  <Text
                    as="label"
                    htmlFor="register-password"
                    size="2"
                    weight="medium"
                     style={{ display: 'block', marginBlockEnd: '6px' }}
                  >
                    {t('auth.passwordLabel')}
                  </Text>
                  <TextField.Root 
                    id="register-password"
                    type="password" 
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={10}
                    aria-describedby="register-password-hint"
                    required
                  >
                    <TextField.Slot>
                      <LockClosedIcon height="16" width="16" />
                    </TextField.Slot>
                  </TextField.Root>
                  <Text
                    as="p"
                    id="register-password-hint"
                    size="1"
                    color="gray"
                    style={{ marginBlockStart: '6px' }}
                  >
                    {t('auth.passwordHint')}
                  </Text>
                </Box>

                <Text as="label" size="2" htmlFor="register-privacy">
                  <Flex gap="2" align="start">
                    <Checkbox
                      id="register-privacy"
                      checked={acceptPrivacy}
                      onCheckedChange={(checked) => setAcceptPrivacy(checked === true)}
                      aria-required="true"
                    />
                    <span>
                      {t('privacy.registerConsent')}{' '}
                      <RadixLink asChild>
                        <Link to="/privacy" target="_blank" rel="noopener">
                          {t('privacy.readPolicy')}
                        </Link>
                      </RadixLink>
                    </span>
                  </Flex>
                </Text>

                <LoadingButton
                  type="submit"
                  size="3"
                   style={{ width: '100%', marginBlockStart: '12px' }}
                  loading={isSubmitting}
                >
                  {t('auth.registerButton')}
                </LoadingButton>
              </Flex>
            </form>

            <GoogleSignInButton onCredential={handleGoogleCredential} text="signup_with" />

            <Flex justify="center" mt="5" gap="2">
              <Text size="2" color="gray">{t('auth.hasAccount')}</Text>
              <RadixLink asChild size="2">
                <Link to="/login">{t('auth.signinLink')}</Link>
              </RadixLink>
            </Flex>
          </Box>
        </Card>
      </Flex>
    </Container>
  );
};

export default Register;
