import { ImageResponse } from 'next/og';

export const alt = 'Ethasfish Farms — Fresh Nile Tilapia, Fingerlings & Aquaculture in Kenya';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #040C1A 0%, #0B1F3A 52%, #1C6EA8 100%)',
          color: '#EAF2FB',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '10px 22px',
              borderRadius: '999px',
              background: 'rgba(127, 194, 232, 0.16)',
              border: '1px solid rgba(127, 194, 232, 0.4)',
              fontSize: '20px',
              fontWeight: 600,
              color: '#AEDCF5'
            }}
          >
            <span>Lake Victoria · Kisumu County, Kenya</span>
          </div>
          <div style={{ fontSize: '22px', fontWeight: 600, color: '#7FC2E8' }}>
            www.ethasfishfarms.com
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '980px' }}>
          <div style={{ fontSize: '74px', fontWeight: 800, lineHeight: 1.05, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
            Ethasfish Farms
          </div>
          <div style={{ fontSize: '36px', fontWeight: 600, lineHeight: 1.25, color: '#AEDCF5' }}>
            Fresh Nile Tilapia, Certified Fingerlings, Floating Fish Feeds &amp; Aquaculture Consultancy
          </div>
          <div style={{ fontSize: '24px', lineHeight: 1.45, color: 'rgba(234, 242, 251, 0.85)' }}>
            Hormone-free Lake Victoria cage &amp; pond aquaculture · Tilapia &amp; Catfish farming support · Order online with M-Pesa
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
          {['Whole & Filleted Tilapia', '3–5cm Fingerlings', '25% Protein Feeds', 'M-Pesa Delivery'].map((tag) => (
            <div
              key={tag}
              style={{
                padding: '12px 22px',
                borderRadius: '14px',
                background: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.18)',
                fontSize: '20px',
                fontWeight: 600,
                color: '#FFFFFF'
              }}
            >
              {tag}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
