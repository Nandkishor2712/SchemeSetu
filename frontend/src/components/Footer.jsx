import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Linkedin } from 'lucide-react';
import nandkishorImg from '../assets/team/nandkishor.jpg';
import surajImg from '../assets/team/suraj.jpg';
import dhanajiImg from '../assets/team/dhanaji.jpg';

const TEAM_MEMBERS = [
  {
    name: 'Nandkishor Firange',
    initials: 'NF',
    image: nandkishorImg,
    linkedin: 'https://www.linkedin.com/in/nandkishor-firange-438161287',
  },
  {
    name: 'Suraj Shinde',
    initials: 'SS',
    image: surajImg,
    linkedin: 'https://www.linkedin.com/in/suraj-shinde-73162a336',
  },
  {
    name: 'Dhanaji Shrimangale',
    initials: 'DS',
    image: dhanajiImg,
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
        <span className="site-footer-eyebrow">Developed by</span>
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
              </div>
              <span className="footer-dev-name">{member.name}</span>
              <span className="footer-linkedin-badge" aria-hidden="true">
                <Linkedin size={11} />
              </span>
            </a>
          ))}
        </div>
        <span className="site-footer-bottom">
          SchemeSetu · Guidance Only ·{' '}
          <Link to="/help#feedback" style={{ color: '#2dd4bf', textDecoration: 'underline' }}>
            Give Feedback
          </Link>
        </span>
      </div>
    </footer>
  );
}
