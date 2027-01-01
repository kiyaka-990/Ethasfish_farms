import type { Metadata } from 'next';
import Link from 'next/link';
import LegalPage, { type LegalSection } from '@/components/LegalPage';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Privacy Policy',
  description:
    'How Ethasfish Farms collects, uses, shares and protects your personal information when you order fresh Nile tilapia, fingerlings or feeds online at www.ethasfishfarms.com or contact us on WhatsApp.',
  path: '/privacy-policy',
  keywords: ['Ethasfish Farms privacy policy', 'customer data protection Kenya', 'M-Pesa order privacy']
});

const sections: LegalSection[] = [
  {
    id: 'who-we-are',
    heading: 'Who we are',
    body: (
      <>
        <p>
          Ethasfish Farms (&ldquo;Ethasfish&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) is a fish farm based at
          Othany East, Seme Sub-County, Kisumu County, Kenya. This Privacy Policy explains how we collect, use,
          share and protect personal information when you visit{' '}
          <Link href="/">www.ethasfishfarms.com</Link>, place an order, contact us on WhatsApp or phone, or
          otherwise interact with us.
        </p>
        <p>
          For privacy questions or requests, contact us on WhatsApp or phone at{' '}
          <a href="tel:+254712696427">+254 712 696427</a> or <a href="tel:+254737548998">+254 737 548998</a>,
          or email <a href="mailto:info@ethasfarms.co.ke">info@ethasfarms.co.ke</a>.
        </p>
      </>
    )
  },
  {
    id: 'information-we-collect',
    heading: 'Information we collect',
    body: (
      <>
        <p>We only collect information we need to serve you. This may include:</p>
        <ul>
          <li>
            <strong>Order and delivery details:</strong> your name, phone number (including your M-Pesa number),
            email address (optional), delivery address, order notes, items ordered and order number.
          </li>
          <li>
            <strong>Payment information:</strong> when you pay via M-Pesa Paybill 4998292, we receive the payment
            confirmation, amount, transaction reference and the phone number used to pay so we can match your
            payment to your order. We do <strong>not</strong> receive or store your M-Pesa PIN.
          </li>
          <li>
            <strong>Communications:</strong> messages and details you send us through WhatsApp, phone calls,
            email, the contact form or the website chat assistant &mdash; including your phone number if you ask
            us to call you back.
          </li>
          <li>
            <strong>Account details:</strong> if you sign in to an account on our website, we receive basic
            account information such as your name and email address from our sign-in provider.
          </li>
          <li>
            <strong>Technical and usage information:</strong> basic device and browser information, approximate
            location derived from your IP address, pages visited, and security logs collected automatically when
            you use the website.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'how-we-use-information',
    heading: 'How we use your information',
    body: (
      <>
        <p>We use personal information to:</p>
        <ul>
          <li>process, confirm, pack and deliver your orders, and send receipts and delivery updates via WhatsApp, SMS or email;</li>
          <li>arrange scheduled dispatch and coordinate delivery riders or transport partners;</li>
          <li>respond to enquiries, quotes, wholesale requests, complaints, replacements and refunds;</li>
          <li>keep records of orders, payments and stock for accounting and business administration;</li>
          <li>prevent fraud, abuse and misuse of our website and ordering system;</li>
          <li>maintain, secure and improve our website, products and customer service; and</li>
          <li>comply with applicable legal and regulatory obligations.</li>
        </ul>
        <p>
          We process personal information in line with the Kenya Data Protection Act, 2019 &mdash; for example,
          to take steps you ask us to take before or when you order, to meet our legal obligations, and for our
          legitimate business interests in operating and protecting our service.
        </p>
      </>
    )
  },
  {
    id: 'sharing-information',
    heading: 'Sharing your information',
    body: (
      <>
        <p>
          <strong>We do not sell your personal information.</strong> We share it only where needed, including:
        </p>
        <ul>
          <li>
            <strong>Delivery and dispatch:</strong> our delivery riders and transport partners receive the name,
            phone number, delivery address and order details needed to deliver your order.
          </li>
          <li>
            <strong>Payment processing:</strong> M-Pesa payment details are processed through the M-Pesa system
            so we can confirm and reconcile your payment.
          </li>
          <li>
            <strong>Service providers:</strong> trusted providers who help us host and secure the website, store
            data, manage sign-in, and send WhatsApp, SMS or email messages.
          </li>
          <li>
            <strong>Legal and safety reasons:</strong> where required by law, court order or a lawful authority,
            or where necessary to protect our rights, customers or the public.
          </li>
        </ul>
      </>
    )
  },
  {
    id: 'cookies-and-storage',
    heading: 'Cookies and local storage',
    body: (
      <>
        <p>Our website uses cookies and your browser&apos;s local storage to make ordering work, including:</p>
        <ul>
          <li>keeping the items in your shopping cart and your checkout progress;</li>
          <li>remembering preferences such as theme and accessibility settings;</li>
          <li>keeping you signed in when you use an account; and</li>
          <li>protecting the website against abuse and fraud.</li>
        </ul>
        <p>
          You can clear or block cookies and local storage in your browser settings. Some parts of the site, such
          as the cart, checkout and account sign-in, may stop working properly if you do.
        </p>
      </>
    )
  },
  {
    id: 'retention',
    heading: 'How long we keep information',
    body: (
      <>
        <p>
          We keep personal information for as long as needed to fulfil orders, provide receipts and after-sales
          support (including the 24-hour quality complaint window in our Delivery &amp; Refund Policy), resolve
          disputes, prevent fraud, and meet our legal, accounting and tax obligations. When information is no
          longer needed, we delete it or anonymise it.
        </p>
      </>
    )
  },
  {
    id: 'security',
    heading: 'How we protect information',
    body: (
      <>
        <p>
          We use reasonable technical and organisational safeguards to protect personal information against loss,
          misuse and unauthorised access. However, no method of sending information over the internet or storing
          it electronically is completely secure, so we cannot guarantee absolute security. Please keep your
          account sign-in details private and never share your M-Pesa PIN with anyone &mdash; including our staff.
        </p>
      </>
    )
  },
  {
    id: 'your-rights',
    heading: 'Your rights',
    body: (
      <>
        <p>Under the Kenya Data Protection Act, 2019, you have rights to:</p>
        <ul>
          <li>be informed whether we hold personal information about you and access it;</li>
          <li>ask us to correct inaccurate or misleading information;</li>
          <li>ask us to delete information we no longer have a lawful reason to keep;</li>
          <li>object to or ask us to restrict certain processing;</li>
          <li>request a copy of information you gave us in a portable format; and</li>
          <li>withdraw consent where we rely on consent, without affecting processing already done.</li>
        </ul>
        <p>
          To exercise these rights, contact us using the details in section 11. We may ask you to verify your
          identity before acting on a request. If you are not satisfied with how we handle your information, you
          may lodge a complaint with the Office of the Data Protection Commissioner (ODPC) in Kenya.
        </p>
      </>
    )
  },
  {
    id: 'children',
    heading: "Children's privacy",
    body: (
      <>
        <p>
          Our website and ordering service are intended for adults. We do not knowingly collect personal
          information from children under 18. If you believe a child has given us personal information, contact
          us and we will take steps to delete it.
        </p>
      </>
    )
  },
  {
    id: 'changes',
    heading: 'Changes to this policy',
    body: (
      <>
        <p>
          We may update this Privacy Policy from time to time as our services or legal requirements change. The
          updated version will be posted on this page with a new &ldquo;Last updated&rdquo; date. Where changes
          are significant, we may also highlight them on the website or through our usual contact channels.
        </p>
      </>
    )
  },
  {
    id: 'contact',
    heading: 'Contact us',
    body: (
      <>
        <p>For any privacy question or request, reach us at:</p>
        <ul>
          <li>
            <strong>WhatsApp or phone:</strong> <a href="tel:+254712696427">+254 712 696427</a> /{' '}
            <a href="tel:+254737548998">+254 737 548998</a>
          </li>
          <li>
            <strong>Email:</strong> <a href="mailto:info@ethasfarms.co.ke">info@ethasfarms.co.ke</a>
          </li>
          <li>
            <strong>Address:</strong> Ethasfish Farms, Othany East, Seme Sub-County, Kisumu County, Kenya
          </li>
        </ul>
        <p>
          See also our <Link href="/terms-of-service">Terms of Service</Link> and{' '}
          <Link href="/delivery-refund-policy">Delivery &amp; Refund Policy</Link>.
        </p>
      </>
    )
  }
];

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro="How Ethasfish Farms collects, uses and protects your personal information when you visit our website, order our products or contact our team."
      path="/privacy-policy"
      sections={sections}
    />
  );
}
