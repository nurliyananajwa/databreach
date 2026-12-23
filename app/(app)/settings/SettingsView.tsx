import Icon from "@/components/app/hub/icons";
import ProfileForm from "./ProfileForm";

// Your details, one row each; only the name can be changed here.
export default function SettingsView({ name, email, role }: { name: string; email: string; role: string }) {
  return (
    <section className="set-tile" aria-labelledby="prof-h">
      <h2 id="prof-h">Profile</h2>
      <p className="pg-quiet">How you appear to your team.</p>
      <ProfileForm name={name} email={email} role={role} />
      <p className="set-note"><Icon name="lock" />Your account was set up by your organisation. Only your name can be changed here.</p>
    </section>
  );
}
