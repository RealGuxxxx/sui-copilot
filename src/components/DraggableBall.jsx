import React, { useState, useEffect, useRef, useCallback } from 'react';

const DraggableBall = ({ onClick }) => {
  const ballRef = useRef(null);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const [position, setPosition] = useState({ x: window.innerWidth - 70, y: window.innerHeight / 2 - 30 });
  const didDrag = useRef(false);

  const handleMouseUp = useCallback(() => {
    if (!isDragging.current) return;
    isDragging.current = false;
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
    
    setPosition(currentPos => {
      if (currentPos.x + 30 < window.innerWidth / 2) {
        return { ...currentPos, x: 10 };
      } else {
        return { ...currentPos, x: window.innerWidth - 70 };
      }
    });
  }, []);

  const handleMouseMove = useCallback((e) => {
    if (!isDragging.current) return;
    e.preventDefault();
    didDrag.current = true;
    setPosition({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    });
  }, []);

  const handleMouseDown = (e) => {
    e.preventDefault();
    didDrag.current = false;
    isDragging.current = true;
    const rect = ballRef.current.getBoundingClientRect();
    dragStart.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  useEffect(() => {
    const handleResize = () => {
      setPosition(p => ({
        x: window.innerWidth - 70,
        y: p.y > window.innerHeight - 60 ? window.innerHeight - 60 : p.y,
      }));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div
      ref={ballRef}
      className='floating-ball'
      style={{
        position: 'fixed',
        top: `${position.y}px`,
        left: `${position.x}px`,
        width: '60px',
        height: '60px',
        cursor: 'grab',
        willChange: 'transform',
        borderRadius: '50%',
        background: '#6C5CE7',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        zIndex: 10000,
      }}
      onMouseDown={handleMouseDown}
      onClick={() => {
        if (!didDrag.current) {
          onClick();
        }
      }}
    >
      <div className="icon-wrapper">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M2 12C2 12 5 4 12 4C19 4 22 12 22 12C22 12 19 20 12 20C5 20 2 12 2 12Z" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M12 15C13.6569 15 15 13.6569 15 12C15 10.3431 13.6569 9 12 9C10.3431 9 9 10.3431 9 12C9 13.6569 10.3431 15 12 15Z" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </div>
    </div>
  );
};

export default DraggableBall;
