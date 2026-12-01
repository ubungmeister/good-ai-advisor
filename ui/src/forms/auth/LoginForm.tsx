import { useForm } from "react-hook-form";
import { useLogin, type LoginCredentials } from "../../hooks";

export function LoginForm() {
  const login = useLogin();
  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors },
  } = useForm<LoginCredentials>({
    defaultValues: { email: "", password: "" },
    mode: "onBlur",
  });

  const submitCredentials = handleSubmit((credentials) => {
    login.authenticate(credentials);
    resetField("password");
  });

  return (
    <form onSubmit={submitCredentials}>
      <label htmlFor="login-email">Email</label>
      <input
        id="login-email"
        type="email"
        autoComplete="username"
        required
        aria-invalid={Boolean(errors.email)}
        aria-describedby={errors.email ? "login-email-error" : undefined}
        {...register("email", { required: "Email is required" })}
        disabled={login.isPending}
      />
      {errors.email && (
        <p id="login-email-error" role="alert">
          {errors.email.message}
        </p>
      )}

      <label htmlFor="login-password">Password</label>
      <input
        id="login-password"
        type="password"
        autoComplete="current-password"
        required
        aria-invalid={Boolean(errors.password)}
        aria-describedby={
          errors.password ? "login-password-error" : undefined
        }
        {...register("password", { required: "Password is required" })}
        disabled={login.isPending}
      />
      {errors.password && (
        <p id="login-password-error" role="alert">
          {errors.password.message}
        </p>
      )}

      <button type="submit" disabled={login.isPending}>
        {login.isPending ? "Signing in..." : "Sign in"}
      </button>

      {login.isError && (
        <p role="alert">Unable to sign in. Check your email and password.</p>
      )}
    </form>
  );
}
