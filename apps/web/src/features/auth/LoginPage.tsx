import { zodResolver } from '@hookform/resolvers/zod';
import {
  type AuthSessionResponse,
  loginRequestSchema,
  type LoginRequestDto
} from '@ch/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@ch/ui';
import { Lock, LogIn } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { APP_CONFIG, apiFetch, getApiErrorMessage } from '../../shared/api-client.js';
import { useAuthStore } from '../../shared/auth-store.js';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const status = useAuthStore((s) => s.status);
  const setSession = useAuthStore((s) => s.setSession);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm<LoginRequestDto>({
    resolver: zodResolver(loginRequestSchema),
    defaultValues: { email: '', password: '' }
  });

  if (status === 'authenticated') {
    const redirectTo =
      (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={redirectTo} replace />;
  }

  const onSubmit = async (values: LoginRequestDto) => {
    setSubmitError(null);
    try {
      const session = await apiFetch<AuthSessionResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(values)
      });
      setSession(session);
      const redirectTo =
        (location.state as { from?: string } | null)?.from ?? '/';
      void navigate(redirectTo, { replace: true });
    } catch (error) {
      setSubmitError(getApiErrorMessage(error, 'Authentication failed'));
    }
  };

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-md flex-col justify-center">
      <Card>
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between">
            <Badge variant="secondary">Phase 1.2 Auth</Badge>
            <Lock className="h-4 w-4 text-muted-foreground" />
          </div>
          <CardTitle className="text-xl">{APP_CONFIG.appName}</CardTitle>
          <CardDescription>
            Sign in with your provisioned corporate account to access Enterprise Workspace
            controls.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
            {submitError && (
              <div
                role="alert"
                className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
              >
                {submitError}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-xs font-medium">
                Corporate Email
              </label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="owner@corp.local"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? 'login-email-error' : undefined}
                {...register('email')}
              />
              {errors.email && (
                <p id="login-email-error" className="text-xs text-rose-700 dark:text-rose-400">
                  {errors.email.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-xs font-medium">
                Password
              </label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'login-password-error' : undefined}
                {...register('password')}
              />
              {errors.password && (
                <p id="login-password-error" className="text-xs text-rose-700 dark:text-rose-400">
                  {errors.password.message}
                </p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              <LogIn className="h-4 w-4" />
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <div className="mt-5 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            Initial owner provisioning uses environment configuration via{' '}
            <code className="font-mono text-foreground">owner:bootstrap</code>. No default
            passwords are embedded in the client bundle.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
