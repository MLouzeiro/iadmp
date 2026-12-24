import styles from './surface.module.css';

interface CardProps {
  children: React.ReactNode;
  className?: string;
}

const Card = ({ children, className = '' }: CardProps) => {
  return (
    <article className={[styles.card, className].filter(Boolean).join(' ')}>
      {children}
    </article>
  );
};

export default Card;
