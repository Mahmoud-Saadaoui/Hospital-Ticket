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
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import useTheme from '../hooks/useTheme';
import useAuth from '../hooks/useAuth';

export const Header = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const { t, i18n } = useTranslation();
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  // Switch Theme
  const { setTheme } = useTheme();
  const onThemeChange = (newTheme) => setTheme(newTheme);
  const onLanguageChange = (lng) => i18n.changeLanguage(lng);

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
      { to: '/', label: t('header.home', { defaultValue: 'Accueil' }), end: true },
      { to: '/doctors', label: t('header.doctors', { defaultValue: 'Doctors' }) },
    ];
  } else if (isAdmin) {
    navLinks = [
      { to: '/admin', label: t('header.dashboard', { defaultValue: 'Dashboard' }), end: true },
      { to: '/admin/doctors', label: t('header.doctors', { defaultValue: 'Doctors' }) },
      { to: '/admin/users', label: t('header.users', { defaultValue: 'Users' }) },
      { to: '/admin/appointments', label: t('header.appointments', { defaultValue: 'Appointments' }) },
    ];
  } else {
    navLinks = [
      { to: '/', label: t('header.home', { defaultValue: 'Accueil' }), end: true },
      { to: '/doctors', label: t('header.doctors', { defaultValue: 'Doctors' }) },
      { to: '/appointments', label: t('header.myAppointments', { defaultValue: 'Mes rendez-vous' }) },
    ];
  }

  const logoTarget = isAuthenticated && isAdmin ? '/admin' : '/';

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
              <Link to={logoTarget} style={{ textDecoration: 'none', color: 'inherit' }}>
                <Text weight="bold" size="5">
                  {t('header.appName')}
                </Text>
              </Link>
            </Flex>

            {/* 2. Navigation Desktop */}
            <Flex
              asChild
              gap="1"
              align="center"
              display={{ initial: 'none', md: 'flex' }}
            >
              <nav aria-label={t('header.navigation', { defaultValue: 'Navigation' })}>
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

            {/* 3. Actions Desktop (à droite) */}
            <Flex gap="3" align="center" display={{ initial: 'none', md: 'flex' }}>
              {/* Paramètres : thème + langue */}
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
                  <DropdownMenu.Sub>
                    <DropdownMenu.SubTrigger>
                      <SunIcon width="16" height="16" style={{ marginInlineEnd: 8 }} />
                      {t('header.theme')}
                    </DropdownMenu.SubTrigger>
                    <DropdownMenu.SubContent>
                      <DropdownMenu.Item onClick={() => onThemeChange('light')}>
                        <SunIcon width="14" height="14" /> {t('header.light')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onThemeChange('dark')}>
                        <MoonIcon width="14" height="14" /> {t('header.dark')}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onThemeChange('system')}>
                        <DesktopIcon width="14" height="14" /> {t('header.system')}
                      </DropdownMenu.Item>
                    </DropdownMenu.SubContent>
                  </DropdownMenu.Sub>

                  <DropdownMenu.Sub>
                    <DropdownMenu.SubTrigger>
                      <GlobeIcon width="16" height="16" style={{ marginInlineEnd: 8 }} />
                      {t('header.language')}
                    </DropdownMenu.SubTrigger>
                    <DropdownMenu.SubContent>
                      <DropdownMenu.Item onClick={() => onLanguageChange('fr')}>
                        Français {i18n.language === 'fr' && '✓'}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onLanguageChange('en')}>
                        English {i18n.language === 'en' && '✓'}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onLanguageChange('ar')}>
                        العربية {i18n.language === 'ar' && '✓'}
                      </DropdownMenu.Item>
                    </DropdownMenu.SubContent>
                  </DropdownMenu.Sub>
                </DropdownMenu.Content>
              </DropdownMenu.Root>

              <Separator orientation="vertical" size="2" style={{ height: 20 }} />

              {isAuthenticated ? (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    <button
                      aria-label={t('header.profile')}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    >
                      <Avatar
                        size="2"
                        src={user?.profilePhoto?.url}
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

            {/* Menu Mobile */}
            <Box display={{ initial: 'block', md: 'none' }}>
              <DropdownMenu.Root open={isOpen} onOpenChange={setIsOpen}>
                <DropdownMenu.Trigger>
                  <IconButton
                    variant="ghost"
                    color="gray"
                    size="3"
                    aria-label={t('header.menu', { defaultValue: 'Menu' })}
                  >
                    {isOpen ? (
                      <Cross2Icon width="20" height="20" />
                    ) : (
                      <HamburgerMenuIcon width="20" height="20" />
                    )}
                  </IconButton>
                </DropdownMenu.Trigger>

                <DropdownMenu.Content variant="soft" size="2" style={{ minWidth: 220 }}>
                  {/* Liens de navigation selon le rôle */}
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

                  <DropdownMenu.Sub>
                    <DropdownMenu.SubTrigger>
                      <GearIcon width="14" height="14" style={{ marginInlineEnd: 6 }} />
                      {t('header.theme')}
                    </DropdownMenu.SubTrigger>
                    <DropdownMenu.SubContent>
                      <DropdownMenu.Item onClick={() => onThemeChange('light')}>{t('header.light')}</DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onThemeChange('dark')}>{t('header.dark')}</DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onThemeChange('system')}>{t('header.system')}</DropdownMenu.Item>
                    </DropdownMenu.SubContent>
                  </DropdownMenu.Sub>

                  <DropdownMenu.Sub>
                    <DropdownMenu.SubTrigger>
                      <GlobeIcon width="14" height="14" style={{ marginInlineEnd: 6 }} />
                      {t('header.language')}
                    </DropdownMenu.SubTrigger>
                    <DropdownMenu.SubContent>
                      <DropdownMenu.Item onClick={() => onLanguageChange('fr')}>
                        Français {i18n.language === 'fr' && '✓'}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onLanguageChange('en')}>
                        English {i18n.language === 'en' && '✓'}
                      </DropdownMenu.Item>
                      <DropdownMenu.Item onClick={() => onLanguageChange('ar')}>
                        العربية {i18n.language === 'ar' && '✓'}
                      </DropdownMenu.Item>
                    </DropdownMenu.SubContent>
                  </DropdownMenu.Sub>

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