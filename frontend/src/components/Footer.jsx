import React, { useState } from 'react';
import { ExternalLink, Linkedin } from 'lucide-react';

const TEAM_MEMBERS = [
  {
    name: 'Nandkishor Firange',
    initials: 'NF',
    role: 'Developer',
    image: '/team/nandkishor.jpg',
    linkedin: 'https://www.linkedin.com/in/nandkishor-firange-438161287',
  },
  {
    name: 'Suraj Shinde',
    initials: 'SS',
    role: 'Developer',
    image: '/team/suraj.jpg',
    linkedin: 'https://www.linkedin.com/in/suraj-shinde-73162a336',
  },
  {
    name: 'Dhanaji Shrimangale',
    initials: 'DS',
    role: 'Developer',
    image: '/team/dhanaji.jpg',
    linkedin: 'https://www.linkedin.com/in/dhanaji-shrimangale-068385388',
  },
];

function TeamAvatar({ src, initials, name }) {
  const [imgFailed, setImgFailed] = useState(false);
  if (imgFailed || !src) {
    return (
      <div className="footer-avatar-fallback" aria-hidden="true">
        {initials}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={name}
      className="footer-avatar-img"
      onError={() => setImgFailed(true)}
    />
  );
}

export default function Footer() {
  return (
    <footer className="site-footer no-print">
      <div className="site-footer-inner">
        <div className="site-footer-eyebrow">Developed by</div>
        <div className="footer-team-grid">
          {TEAM_MEMBERS.map((member) => (
            <a
              key={member.name}
              href={member.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-dev-card"
              aria-label={`${member.name} on LinkedIn`}
            >
              <div className="footer-avatar-wrap">
                <TeamAvatar src={member.image} initials={member.initials} name={member.name} />
                <span className="footer-linkedin-badge" aria-hidden="true">
                  <Linkedin size={11} />
                </span>
              </div>
              <div className="footer-dev-info">
                <div className="footer-dev-name">
                  {member.name} <ExternalLink size={12} style={{ opacity: 0.7 }} />
                </div>
                <div className="footer-dev-role">{member.role} · LinkedIn</div>
              </div>
            </a>
          ))}
        </div>
        <div className="site-footer-bottom">
          SchemeSetu · Plain-Language Scheme Discovery &amp; Readiness · Guidance Only
        </div>
      </div>
    </footer>
  );
}
