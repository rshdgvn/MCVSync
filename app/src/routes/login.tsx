import { useState } from "react";
import { Link, Navigate, createFileRoute } from "@tanstack/react-router";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { AuthCard } from "@/components/AuthCard";
import { LoadingButton } from "@/components/LoadingButton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitForm } from "@/components/SubmitForm";
import { useLoginMutation, useMeQuery } from "@/hooks/useAuth";
import { getErrorMessage } from "@/lib/errors";

export const Route = createFileRoute("/login")({
  component: LoginPage,
});

function LoginPage() {
  const meQuery = useMeQuery();
  const loginMutation = useLoginMutation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  if (meQuery.data) {
    return <Navigate to="/" replace />;
  }

  function handleSubmit() {
    return loginMutation.mutateAsync({ email, password, remember: rememberMe });
  }

  return (
    <AuthCard title="Welcome Back" description="Sign in to your MCVSync account to continue.">
      <SubmitForm onSubmit={handleSubmit} noValidate={false} className="flex flex-col gap-4">
        {loginMutation.isError && (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{getErrorMessage(loginMutation.error)}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Email Address</Label>
          <Input
            id="email"
            type="email"
            required
            autoComplete="username"
            placeholder="you@clinic.ph"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              to="/forgot-password"
              className="text-xs font-medium text-primary hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="pr-11 md:pr-9"
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground md:w-9"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>

        <label className="flex min-h-11 items-center gap-2 text-sm text-foreground md:min-h-0">
          <Checkbox
            checked={rememberMe}
            onCheckedChange={(checked) => setRememberMe(checked === true)}
          />
          Remember me
        </label>

        <LoadingButton
          type="submit"
          className="w-full"
          isPending={loginMutation.isPending}
          pendingText="Signing in..."
        >
          Log In
        </LoadingButton>
      </SubmitForm>
    </AuthCard>
  );
}
