import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '../../components/Icon';
import { CopyButton, ErrorState, Spinner } from '../../components/primitives';
import { useStaticConfig, qk } from '../../lib/queries';
import { errorMessage } from '../../lib/format';

interface Props {
  instanceId: string;
}

export function ConfigTab({ instanceId }: Props) {
  const queryClient = useQueryClient();
  const configQuery = useStaticConfig(instanceId);

  if (configQuery.isLoading) {
    return <div className="card"><Spinner label="加载静态配置" /></div>;
  }

  if (configQuery.isError) {
    return (
      <ErrorState
        title="无法读取静态配置"
        message={errorMessage(configQuery.error)}
        onRetry={() => queryClient.invalidateQueries({ queryKey: qk.staticConfig(instanceId) })}
      />
    );
  }

  const config = configQuery.data ?? {};
  const entries = Object.entries(config);
  const raw = JSON.stringify(config, null, 2);

  return (
    <>
      <div className="banner warn">
        <Icon name="alert" />
        <span className="banner-text">
          静态配置只读。监听、代理组、DNS、Admin、OTel 等修改需要编辑设备上的 <span className="mono">autoproxy.toml</span> 并重启 AutoProxy；Web 端不提供重启能力。
        </span>
        <div className="banner-actions">
          <CopyButton value={raw} label="复制完整 JSON" />
        </div>
      </div>

      <div className="config-grid mt-16">
        {entries.map(([key, value]) => (
          <section key={key} className="card config-card">
            <div className="panel-head" style={{ padding: 0, marginBottom: 10 }}>
              <div>
                <div className="panel-title">
                  <Icon name={iconForKey(key)} />
                  {key}
                </div>
                <div className="panel-sub">static-config / {key}</div>
              </div>
              <CopyButton value={JSON.stringify(value, null, 2)} label={`复制 ${key}`} />
            </div>
            <pre className="config-pre">{JSON.stringify(value, null, 2)}</pre>
          </section>
        ))}
      </div>
    </>
  );
}

function iconForKey(key: string): string {
  switch (key) {
    case 'listen':
      return 'network';
    case 'proxy':
    case 'proxy_groups':
      return 'route';
    case 'dns':
      return 'globe';
    case 'admin':
      return 'lock';
    case 'otel':
      return 'activity';
    default:
      return 'settings';
  }
}
