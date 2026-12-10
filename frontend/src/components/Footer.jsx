import { Container, Flex, Box, Text, Link, Separator } from '@radix-ui/themes';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { useClinicBranding } from '../hooks/useClinic';
import { useAppVersion } from '../hooks/useAppVersion';
import useAuth from '../hooks/useAuth';

const Footer = () => {
  const { t } = useTranslation();
  const currentYear = new Date().getFullYear();
  const branding = useClinicBranding();
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  // T53: admins see the running version (from GET /health).
  const { data: version } = useAppVersion({ enabled: isAdmin });

  return (
    <Box
      asChild
      style={{
        borderTop: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-surface)',
         marginBlockStart: 'auto',
      }}
    >
      <footer>
        <Container size="4" px="4" py="5">
          <Flex
            direction={{ initial: 'column', sm: 'row' }}
            align="center"
            justify="between"
            gap="4"
          >
            {/* Nom de la clinique et Copyright */}
            <Flex align="center" gap="2">
              {branding.logoUrl && (
                <img
                  src={branding.logoUrl}
                  alt=""
                  style={{ height: 24, width: 'auto', maxWidth: 96, objectFit: 'contain' }}
                />
              )}
              <Text size="2" weight="bold">
                {branding.name}
              </Text>
              <Text size="2" color="gray">
                © {currentYear} — {t('footer.rights')}
              </Text>
              {isAdmin && version && (
                <Text size="1" color="gray" data-testid="app-version">
                  {t('footer.version', { version })}
                </Text>
              )}
            </Flex>

            {/* Liens utiles */}
            <Flex align="center" gap="4">
              <Link asChild size="2" color="gray" underline="hover">
                <RouterLink to="/privacy">{t('footer.privacy')}</RouterLink>
              </Link>
              <Separator orientation="vertical" size="1" />
              <Link href="#" size="2" color="gray" underline="hover">
                {t('footer.terms')}
              </Link>
              <Separator orientation="vertical" size="1" />
              <Link href="#" size="2" color="gray" underline="hover">
                {t('footer.contact')}
              </Link>
            </Flex>
          </Flex>
        </Container>
      </footer>
    </Box>
  );
};

export default Footer;
