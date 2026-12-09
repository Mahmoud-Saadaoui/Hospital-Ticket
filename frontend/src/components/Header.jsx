import {
  Container,
  Flex,
  Box,
  Text,
  Button,
  IconButton,
  DropdownMenu,
  Avatar,
  Separator,
} from '@radix-ui/themes';
import {
  HamburgerMenuIcon,
  Cross2Icon,
  GearIcon,
  GlobeIcon,
  SunIcon,
  MoonIcon,
  DesktopIcon,
  PersonIcon,
  ExitIcon,
} from '@radix-ui/react-icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import useTheme from '../hooks/useTheme';
import useAuth from '../hooks/useAuth';
import { useClinicBranding } from '../hooks/useClinic';
import { chooseLanguage } from '../config/i18n';

// Langues disponibles : chaque langue est affichée dans son propre nom (jamais traduit)
const LANGUAGES = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
];

export const Header = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { t, i18n } = useTranslation();
  const { user, isAuthenticated, hasRole, isStaff, logout } = useAuth();
  const hasAdminRole = hasRole("admin");
  const navigate = useNavigate();

  // "fr-FR" ou "en-US" (détection du navigateur) deviennent "fr" / "en"
  const currentLanguage = (i18n.resolvedLanguage || i18n.language || 'fr').split('-')[0];

  // Langue et sens d'écriture du document (RTL pour l'arabe).
  // Peut aussi être placé dans App.jsx, une seule fois pour toute l'application.
  useEffect(() => {
    document.documentElement.lang = currentLanguage;
    document.documentElement.dir = i18n.dir(currentLanguage);
  }, [currentLanguage, i18n]);

  const { setTheme } = useTheme();
  const onThemeChange = (newTheme) => setTheme(newTheme);
  const onLanguageChange = (lng) => chooseLanguage(lng, i18n);
  const branding = useClinicBranding();

  const onLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      // The local session is cleared by AuthContext even if the API fails.
    } finally {
      setIsLoggingOut(false);
      navigate('/login', { replace: true });
    }
  };

  const userInitials =
    user?.name
      ?.split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'U';

  // Liens de navigation selon le rôle (affichage uniquement :
  // la sécurité reste assurée par ProtectedRoute / AdminRoute et le backend).
  let navLinks;
  if (!isAuthenticated) {
    navLinks = [
      { to: '/', label: t('header.home'), end: true },
      { to: '/doctors', label: t('header.doctors') },
    ];
  } else if (hasAdminRole) {
    navLinks = [
      { to: '/admin', label: t('header.dashboard'), end: true },
      { to: '/admin/doctors', label: t('header.doctors') },
      { to: '/admin/users', label: t('header.users') },
      { to: '/admin/staff', label: t('admin.staff') },
      { to: '/admin/admins', label: t('admin.admins') },
      { to: '/admin/appointments', label: t('header.appointments') },
      { to: '/admin/audit', label: t('audit.title') },
      { to: '/admin/settings', label: t('clinicSettings.title') },
      { to: '/admin/hours', label: t('clinicHours.title') },
    ];
  } else if (isStaff) {
    navLinks = [
      { to: '/staff', label: t('staff.dashboard'), end: true },
      { to: '/doctors', label: t('header.doctors') },
    ];
  } else {
    navLinks = [
      { to: '/', label: t('header.home'), end: true },
      { to: '/doctors', label: t('header.doctors') },
      { to: '/appointments', label: t('header.myAppointments') },
    ];
  }

  const logoTarget = isAuthenticated && hasAdminRole ? '/admin' : '/';

  // Thème + langue, partagés entre le menu desktop et le menu mobile
  const renderSettingsItems = (iconSize = 14) => (
    <>
      <DropdownMenu.Sub>
        <DropdownMenu.SubTrigger>
          <SunIcon width={iconSize + 2} height={iconSize + 2} style={{ marginInlineEnd: 8 }} />
          {t('header.theme')}
        </DropdownMenu.SubTrigger>
        <DropdownMenu.SubContent>
          <DropdownMenu.Item onClick={() => onThemeChange('light')}>
            <SunIcon width={iconSize} height={iconSize} /> {t('header.light')}
          </DropdownMenu.Item>
          <DropdownMenu.Item onClick={() => onThemeChange('dark')}>
            <MoonIcon width={iconSize} height={iconSize} /> {t('header.dark')}
          </DropdownMenu.Item>
          <DropdownMenu.Item onClick={() => onThemeChange('system')}>
            <DesktopIcon width={iconSize} height={iconSize} /> {t('header.system')}
          </DropdownMenu.Item>
        </DropdownMenu.SubContent>
      </DropdownMenu.Sub>

      <DropdownMenu.Sub>
        <DropdownMenu.SubTrigger>
          <GlobeIcon width={iconSize + 2} height={iconSize + 2} style={{ marginInlineEnd: 8 }} />
          {t('header.language')}
        </DropdownMenu.SubTrigger>
        <DropdownMenu.SubContent>
          {LANGUAGES.map(({ code, label }) => (
            <DropdownMenu.Item key={code} onClick={() => onLanguageChange(code)}>
              {label} {currentLanguage === code && '✓'}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.SubContent>
      </DropdownMenu.Sub>
    </>
  );

  return (
    <Box
      asChild
      style={{
        borderBottom: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-surface)',
        position: 'sticky',
        top: 0,
        zIndex: 50,
      }}
    >
      <header>
        <Container size="4" px="4">
          <Flex align="center" justify="between" py="3" gap="4">
            {/* 1. Logo / Nom de l'app */}
            <Flex align="center" gap="2">
              <Link
                to={logoTarget}
                style={{ textDecoration: 'none', color: 'inherit', display: 'flex', alignItems: 'center', gap: 8 }}
              >
                {branding.logoUrl && (
                  <img
                    src={branding.logoUrl}
                    alt=""
                    data-testid="clinic-logo"
                    style={{ height: 32, width: 'auto', maxWidth: 120, objectFit: 'contain' }}
                  />
                )}
                <Text weight="bold" size="5">
                  {branding.name}
                </Text>
              </Link>
            </Flex>

            {/* 2. Navigation Desktop */}
            <Flex asChild gap="1" align="center" display={{ initial: 'none', md: 'flex' }}>
              <nav aria-label={t('header.navigation')}>
                {navLinks.map((link) => (
                  <NavLink key={link.to} to={link.to} end={link.end} style={{ textDecoration: 'none' }}>
                    {({ isActive }) => (
                      <Button
                        variant={isActive ? 'soft' : 'ghost'}
                        color={isActive ? undefined : 'gray'}
                        asChild
                      >
                        <span>{link.label}</span>
                      </Button>
                    )}
                  </NavLink>
                ))}
              </nav>
            </Flex>

            {/* 3. Actions Desktop */}
            <Flex gap="3" align="center" display={{ initial: 'none', md: 'flex' }}>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                  <IconButton
                    variant="ghost"
                    color="gray"
                    size="2"
                    aria-label={t('header.settings')}
                  >
                    <GearIcon width="18" height="18" />
                  </IconButton>
                </DropdownMenu.Trigger>
                <DropdownMenu.Content size="2" style={{ minWidth: 180 }}>
                  {renderSettingsItems(14)}
                </DropdownMenu.Content>
              </DropdownMenu.Root>

              <Separator orientation="vertical" size="2" style={{ height: 20 }} />

              {isAuthenticated ? (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    <button
                      type="button"
                      aria-label={t('header.profile')}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    >
                      <Avatar
                        size="2"
                        fallback={userInitials}
                        radius="full"
                      />
                    </button>
                  </DropdownMenu.Trigger>

                  <DropdownMenu.Content size="2" style={{ minWidth: 190 }}>
                    <DropdownMenu.Item asChild>
                      <Link to="/profile">
                        <PersonIcon width="14" height="14" style={{ marginInlineEnd: 8 }} />
                        {t('header.profile')}
                      </Link>
                    </DropdownMenu.Item>

                    <DropdownMenu.Separator />

                    <DropdownMenu.Item color="red" onClick={onLogout} disabled={isLoggingOut}>
                      <ExitIcon width="14" height="14" style={{ marginInlineEnd: 8 }} />
                      {t('header.logout')}
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              ) : (
                <Flex gap="2" align="center">
                  <Button variant="ghost" color="gray" asChild>
                    <Link to="/login">{t('header.login')}</Link>
                  </Button>
                  <Button variant="solid" asChild>
                    <Link to="/register">{t('header.register')}</Link>
                  </Button>
                </Flex>
              )}
            </Flex>

            {/* 4. Menu Mobile */}
            <Box display={{ initial: 'block', md: 'none' }}>
              <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
                <DropdownMenu.Trigger>
                  <IconButton
                    variant="ghost"
                    color="gray"
                    size="3"
                    aria-label={t('header.menu')}
                  >
                    {isOpen ? (
                      <Cross2Icon width="20" height="20" />
                    ) : (
                      <HamburgerMenuIcon width="20" height="20" />
                    )}
                  </IconButton>
                </DropdownMenu.Trigger>

                <DropdownMenu.Content variant="soft" size="2" style={{ minWidth: 220 }}>
                  {navLinks.map((link) => (
                    <DropdownMenu.Item key={link.to} asChild>
                      <Link to={link.to}>{link.label}</Link>
                    </DropdownMenu.Item>
                  ))}

                  {isAuthenticated ? (
                    <DropdownMenu.Item asChild>
                      <Link to="/profile">{t('header.profile')}</Link>
                    </DropdownMenu.Item>
                  ) : (
                    <>
                      <DropdownMenu.Item asChild>
                        <Link to="/login">{t('header.login')}</Link>
                      </DropdownMenu.Item>
                      <DropdownMenu.Item asChild>
                        <Link to="/register">{t('header.register')}</Link>
                      </DropdownMenu.Item>
                    </>
                  )}

                  <DropdownMenu.Separator />

                  {renderSettingsItems(14)}

                  {isAuthenticated && (
                    <>
                      <DropdownMenu.Separator />
                      <DropdownMenu.Item color="red" onClick={onLogout} disabled={isLoggingOut}>
                        {t('header.logout')}
                      </DropdownMenu.Item>
                    </>
                  )}
                </DropdownMenu.Content>
              </DropdownMenu.Root>
            </Box>
          </Flex>
        </Container>
      </header>
    </Box>
  );
};
