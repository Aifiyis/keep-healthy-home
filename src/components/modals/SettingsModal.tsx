import { useI18n, type Locale } from '../../lib/i18n';
import { useState } from 'react';
import { Download, KeyRound, RefreshCw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { weekday, type State } from '../../lib/training';
import type { Plan } from '../../lib/plan';
import { downloadBackup, exportCsv } from '../../lib/export';
import { clearRelaySettings, getApiKey, getRelayUrl, setApiKey } from '../../lib/api-key';
import { PROVIDERS, PROVIDER_IDS } from '../../lib/providers';
import LanguageSelect from '../LanguageSelect';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SOURCE_LABEL: Record<Plan['source'], string> = {
  ai: 'AI-generated plan',
  builtin: 'Built-in planner',
  classic: 'Classic programme',
};

function listDays(days: number[], locale: Locale, t: (value: string) => string) {
  const names = [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => t(DAY_NAMES[d]));
  return new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
}

type Props = {
  plan: Plan;
  onRedoSetup: () => void;
  data: State;
  save: (state: State) => void;
  startInput: string;
  onStartInputChange: (date: string) => void;
  nameInput: string;
  onNameInputChange: (name: string) => void;
  onSaveStartDate: () => void;
  onImport: (file: File) => Promise<void>;
  /** Account identity: signed in or not, plus phone tail digits only. */
  signedIn: boolean;
  phoneTail: string | null;
  onOpenLogin: () => void;
  onLogout: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  onClose: () => void;
  onLoadSample: () => void;
  onReset: () => void;
};

export default function SettingsModal({
  plan,
  onRedoSetup,
  data: d,
  save,
  startInput,
  onStartInputChange,
  nameInput,
  onNameInputChange,
  onSaveStartDate,
  onImport,
  signedIn,
  phoneTail,
  onOpenLogin,
  onLogout,
  onChangePassword,
  onClose,
  onLoadSample,
  onReset,
}: Props) {
  const { locale, t } = useI18n();
  const [savedProviders, setSavedProviders] = useState(() =>
    PROVIDER_IDS.filter((id) => !!getApiKey(id) || (id === 'relay' && !!getRelayUrl())),
  );
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountMessage, setAccountMessage] = useState('');
  return (
    <div className="modal-overlay">
      <section
        className="modal settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label={t('Programme settings')}
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow">{t('MAKE IT YOUR ROUTINE')}</span>
            <h2>{t('Your programme')}</h2>
          </div>
          <button className="icon-button" aria-label={t('Close settings')} onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="plan-settings">
          <div>
            <span className="eyebrow">
              {t(plan.provider ? PROVIDERS[plan.provider].label : SOURCE_LABEL[plan.source])}
            </span>
            <strong>{t(plan.title)}</strong>
            <span className="small muted">
              {plan.weeks} {t('weeks ·')} {plan.days.length}
              {t('× per week ·')} {plan.minutes} {t('min')}
            </span>
          </div>
          <button className="secondary" onClick={onRedoSetup}>
            <RefreshCw size={16} /> {t('Redo setup')}
          </button>
        </div>
        <label>
          {t('Programme starts on a Monday')}
          <input
            type="date"
            value={startInput}
            onChange={(e) => onStartInputChange(e.target.value)}
          />
        </label>
        <button
          className="secondary wide"
          disabled={!startInput || weekday(startInput) !== 1}
          onClick={onSaveStartDate}
        >
          {t('Save start date')}
        </button>
        {startInput && weekday(startInput) !== 1 && (
          <p className="small danger">{t('Choose a Monday so the A/B schedule lines up.')}</p>
        )}
        <p className="small muted">
          {t(
            'Changing the date shifts the schedule. Existing logs stay unchanged. Set progression remains optional.',
          )}
        </p>
        <label>
          {t('Display name (optional)')}
          <input
            type="text"
            maxLength={60}
            value={nameInput}
            placeholder={t('Your name')}
            onChange={(e) => onNameInputChange(e.target.value)}
            onBlur={() => {
              const name = nameInput.trim() || undefined;
              if (name !== d.name) save({ ...d, name });
            }}
          />
        </label>
        <h3>{t('Your training guidelines')}</h3>
        <ul className="guidelines">
          <li>
            {t('Strength on')} {listDays(plan.days, locale, t)}
            {t('. Walking or gentle movement on the days between.')}
          </li>
          <li>{t('Train at a time that still lets you protect 7–9 hours of sleep.')}</li>
          <li>
            {t(
              'Start light. Log the weight of one dumbbell or kettlebell, or the total on a barbell.',
            )}
          </li>
          <li>
            {t(
              'Check dumbbell selectors and bench locks before every set. Keep children and pets clear of equipment.',
            )}
          </li>
          <li>
            {t(
              'Lower slowly, breathe normally, and leave spare repetitions. Never push through sharp, spreading or increasing pain.',
            )}
          </li>
          <li>
            {t(
              'If you have a history of back pain or injury, consider a physiotherapy assessment before progressing to challenging loads.',
            )}
          </li>
          <li>
            {t(
              'Seek urgent care for new bladder or bowel problems, groin numbness, or new or worsening leg weakness.',
            )}
          </li>
        </ul>
        <div className="sources">
          <a
            href="https://www.who.int/publications/i/item/9789240015128"
            target="_blank"
            rel="noreferrer"
          >
            {t('WHO physical activity guidelines ↗')}
          </a>
        </div>
        <h3>{t('Account sync')}</h3>
        <p>
          {signedIn
            ? t('Signed in{tail}. Your data syncs automatically.', {
                tail: phoneTail ? ` (${phoneTail})` : '',
              })
            : t('Not signed in. Log in with your phone number to sync your data.')}
        </p>
        {!signedIn && (
          <button className="secondary wide" onClick={onOpenLogin}>
            <KeyRound size={16} /> {t('Log in or register')}
          </button>
        )}
        {signedIn && (
          <>
            <label>
              {t('Current password')}
              <input
                type="password"
                value={currentPassword}
                autoComplete="current-password"
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </label>
            <label>
              {t('New password')}
              <input
                type="password"
                value={newPassword}
                autoComplete="new-password"
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            <label>
              {t('Confirm new password')}
              <input
                type="password"
                value={confirmNewPassword}
                autoComplete="new-password"
                onChange={(e) => setConfirmNewPassword(e.target.value)}
              />
            </label>
            <button
              className="secondary wide"
              disabled={accountBusy || !currentPassword || !newPassword}
              onClick={() => {
                if (newPassword.length < 8) {
                  setAccountMessage('Password must be at least 8 characters.');
                  return;
                }
                if (newPassword !== confirmNewPassword) {
                  setAccountMessage('The two passwords do not match.');
                  return;
                }
                setAccountBusy(true);
                setAccountMessage('');
                void onChangePassword(currentPassword, newPassword).then((ok) => {
                  setAccountBusy(false);
                  if (ok) {
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmNewPassword('');
                    setAccountMessage('Password changed. Other devices have been signed out.');
                  } else {
                    setAccountMessage('Current password is incorrect.');
                  }
                });
              }}
            >
              <KeyRound size={16} /> {t('Change password')}
            </button>
            {accountMessage && <p className="small muted">{t(accountMessage)}</p>}
            <button
              className="secondary wide"
              disabled={accountBusy}
              onClick={() => {
                if (
                  window.confirm(
                    t(
                      'Log out on this device? Syncing stops here; your local log stays on this device.',
                    ),
                  )
                )
                  onLogout();
              }}
            >
              {t('Log out')}
            </button>
          </>
        )}
        <LanguageSelect variant="segmented" />
        <h3>{t('Your data')}</h3>
        <p>
          {t(
            'Your training log stays in this browser. When you request an AI plan, the selected provider receives your setup details and, where supported, any photos you added. Export a backup to move your training log to another device.',
          )}
        </p>
        <div className="two-fields">
          <button className="secondary" onClick={() => exportCsv(d.sessions, plan)}>
            <Download size={16} /> {t('Workout CSV')}
          </button>
          <button className="secondary" onClick={() => downloadBackup(d)}>
            <Download size={16} /> {t('Full backup')}
          </button>
        </div>
        <label className="secondary import-button">
          <Upload size={16} /> {t('Import backup')}
          <input
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void onImport(file);
            }}
          />
        </label>
        <div className="two-fields">
          <button className="secondary" onClick={onLoadSample}>
            <Sparkles size={16} /> {t('Load sample data')}
          </button>
          <button className="secondary danger-button" onClick={onReset}>
            <Trash2 size={16} /> {t('Reset all data')}
          </button>
        </div>
        {savedProviders.map((id) => (
          <button
            key={id}
            className="secondary wide"
            onClick={() => {
              if (id === 'relay') clearRelaySettings();
              else setApiKey(id, null);
              setSavedProviders((providers) => providers.filter((provider) => provider !== id));
            }}
          >
            <KeyRound size={16} /> {t('Forget')} {t(PROVIDERS[id].label)} {t('key')}
          </button>
        ))}
        <p className="small muted">
          {t(
            'Importing or loading sample data replaces the log in this browser. On iPhone, open the site in Safari, then use Share → Add to Home Screen.',
          )}
        </p>
      </section>
    </div>
  );
}
