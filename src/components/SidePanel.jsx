import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';

const AiAvatar = () => (
  <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: '#6C5CE7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
  </div>
);

const markdownComponents = {
  p: ({ node, ...props }) => {
    try {
      const text = node.children[0].value;
      if (text && text.startsWith('⚠️')) { return <p {...props} style={{ color: '#D97706', margin: 0 }} />;
      }
      if (text && text.startsWith('【一句话总结】')) { return <p {...props} style={{ fontWeight: 'bold', margin: 0 }} />;
      }
    } catch (e) {}
    return <p {...props} style={{ margin: 0 }} />;
  },
  ul: ({ node, ...props }) => <ul {...props} style={{ paddingLeft: '20px', margin: '8px 0 0 0' }} />,
  li: ({ node, ...props }) => <li {...props} style={{ marginBottom: '4px' }} />
};

const SidePanel = ({ isOpen, onClose, contractAddress, network, contractType, panelWidth, onWidthChange, setIsSidePanelResizing, selectedText }) => {
  const panelRef = useRef(null);
  const isResizing = useRef(false);
  const [isLoading, setIsLoading] = useState(false);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [error, setError] = useState(null);
  const [messages, setMessages] = useState([]);
  const [currentMessage, setCurrentMessage] = useState('');
  const [selectionContext, setSelectionContext] = useState('');
  const [isTextareaFocused, setIsTextareaFocused] = useState(false);
  const [copiedMessageIndex, setCopiedMessageIndex] = useState(-1);
  const messagesEndRef = useRef(null);

  const handleResizeMouseMove = useCallback((e) => { if (!isResizing.current) return; const newWidth = window.innerWidth - e.clientX; if (newWidth > 350 && newWidth < window.innerWidth - 80) { document.documentElement.style.paddingRight = `${newWidth}px`; if (panelRef.current) { panelRef.current.style.width = `${newWidth}px`; } } }, []);
  const handleResizeMouseUp = useCallback(() => { isResizing.current = false; document.removeEventListener('mousemove', handleResizeMouseMove); document.removeEventListener('mouseup', handleResizeMouseUp); if (panelRef.current) { onWidthChange(panelRef.current.offsetWidth); } setIsSidePanelResizing(false); }, [onWidthChange, handleResizeMouseMove, setIsSidePanelResizing]);
  const handleResizeMouseDown = useCallback((e) => { e.preventDefault(); isResizing.current = true; document.addEventListener('mousemove', handleResizeMouseMove); document.addEventListener('mouseup', handleResizeMouseUp); setIsSidePanelResizing(true); }, [handleResizeMouseMove, handleResizeMouseUp, setIsSidePanelResizing]);

  useEffect(() => { if (messages.length > 0) { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); } }, [messages]);
  useEffect(() => { if (selectedText) { setSelectionContext(selectedText); if (!analysisResult) { setAnalysisResult("Context provided from selection."); setMessages([{ role: 'assistant', content: '你好！检测到你已划选内容，请问你想了解什么？' }]); } } }, [selectedText]);
  useEffect(() => { if (isOpen && contractAddress && network && !analysisResult) { const check = async () => { try { const response = await fetch('http://localhost:8002/api/sui/check_analysis', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address: contractAddress, network: network }), }); const data = await response.json(); if (data.exists) { setAnalysisResult("Previously analyzed data loaded."); setMessages([{ role: 'assistant', content: '你好！检测到已有分析数据，现在你可以直接提问了。' }]); } } catch (err) { console.error("Failed to check for existing analysis:", err); } }; check(); } }, [isOpen, contractAddress, network, analysisResult]);

  const handleAnalyze = async () => {
    setIsLoading(true); setError(null); setAnalysisResult(null);
    try {
      const response = await fetch('http://localhost:8002/api/sui/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address: contractAddress, network: network, type: contractType }), });
      if (!response.ok) { const errData = await response.json(); throw new Error(errData.detail || `Failed to analyze ${contractType || 'item'}`); }
      const data = await response.json();
      setAnalysisResult(data.message);
      setMessages([{ role: 'assistant', content: `你好！我已经分析了${contractType === 'package' ? '合约' : contractType === 'tx' ? '交易' : '账户'}，现在你可以向我提问了。` }]);
    } catch (err) { setError(err.message); } finally { setIsLoading(false); }
  };

  const streamAiResponse = async (history) => {
    setIsLoading(true);
    try {
      const response = await fetch('http://localhost:8002/chat/completions/stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address: contractAddress, network: network, messages: history, language: 'zh' }), });
      if (!response.ok) { const errText = await response.text(); throw new Error(`API Error: ${errText}`); }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let assistantResponse = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        assistantResponse += decoder.decode(value, { stream: true });
        setMessages(prev => {
            const updated = [...prev];
            updated[updated.length - 1] = { ...updated[updated.length - 1], content: assistantResponse };
            return updated;
        });
      }
    } catch (err) {
      setError(err.message);
      setMessages(prev => {
          const lastMsg = prev[prev.length - 1];
          if (lastMsg?.role === 'assistant' && lastMsg?.content === '') { return [...prev.slice(0, -1), { role: 'assistant', content: `抱歉，出错了: ${err.message}` }]; }
          return [...prev, { role: 'assistant', content: `抱歉，出错了: ${err.message}` }];
      });
    } finally { setIsLoading(false); }
  };

  const handleSendMessage = async (messageToSend) => {
    const content = typeof messageToSend === 'string' ? messageToSend : currentMessage;
    if (!content.trim() || isLoading) return;
    const userMessage = { role: 'user', content: content };
    let apiMessages = [...messages];
    if (selectionContext) {
      apiMessages.push({ role: 'user', content: `My question is about this specific context from the page I'm viewing:\n---\n${selectionContext}` });
    }
    apiMessages.push(userMessage);
    setMessages(prev => [...prev, userMessage, { role: 'assistant', content: '' }]);
    setCurrentMessage('');
    setSelectionContext('');
    await streamAiResponse(apiMessages);
  };

  const handleRegenerate = async () => {
    let historyForApi = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        historyForApi = messages.slice(0, i + 1);
        break;
      }
    }
    if (historyForApi.length === 0) return;
    setMessages([...historyForApi, { role: 'assistant', content: '' }]);
    await streamAiResponse(historyForApi);
  };

  const handleCopy = (content, index) => {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedMessageIndex(index);
      setTimeout(() => setCopiedMessageIndex(-1), 2000);
    });
  };

  return (
    <div ref={panelRef} className={`side-panel ${isOpen ? 'open' : ''}`} style={{ width: `${panelWidth}px`, position: 'fixed', right: 0, top: 0, height: '100vh', background: '#F9FAFB', boxShadow: '-2px 0 10px rgba(0,0,0,0.1)', zIndex: 9999, display: 'flex', flexDirection: 'column' }}>
      <style>{`@keyframes dot-bounce { 0%, 80%, 100% { opacity: 0; } 40% { opacity: 1; } }`}</style>
      <div className="resize-handle" onMouseDown={handleResizeMouseDown} style={{ position: 'absolute', left: '-4px', top: 0, width: '8px', height: '100%', cursor: 'col-resize', zIndex: 10 }}></div>
      <button onClick={onClose} className="close-btn" style={{ position: 'absolute', top: '12px', right: '12px', background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#999', zIndex: 5 }}>&times;</button>
      
      <div className="panel-content" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {analysisResult ? (
          <>
            <div style={{ flex: 1, overflowY: 'auto', padding: '20px' }}>
              {messages.map((msg, index) => (
                <div key={index} style={{ marginBottom: '24px' }}>
                  {msg.role === 'user' ? (
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <div style={{ background: '#6C5CE7', color: 'white', padding: '12px 16px', borderRadius: '20px 20px 4px 20px', maxWidth: '85%', textAlign: 'left', wordBreak: 'break-word' }}>
                        <ReactMarkdown components={markdownComponents}>{msg.content}</ReactMarkdown>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                        <AiAvatar />
                        <span style={{ fontWeight: 'bold', color: '#333' }}>AI Assistant</span>
                      </div>
                      <div style={{ paddingLeft: '38px', textAlign: 'left', color: '#333', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                        {isLoading && index === messages.length - 1 && msg.content === '' ? (
                          <div style={{ display: 'flex', gap: '4px', paddingTop: '10px' }}>
                            <span style={{ width: '8px', height: '8px', background: '#aaa', borderRadius: '50%', animation: 'dot-bounce 1.4s infinite ease-in-out both', animationDelay: '-0.32s' }}></span>
                            <span style={{ width: '8px', height: '8px', background: '#aaa', borderRadius: '50%', animation: 'dot-bounce 1.4s infinite ease-in-out both', animationDelay: '-0.16s' }}></span>
                            <span style={{ width: '8px', height: '8px', background: '#aaa', borderRadius: '50%', animation: 'dot-bounce 1.4s infinite ease-in-out both' }}></span>
                          </div>
                        ) : (
                          <ReactMarkdown components={markdownComponents}>{msg.content.replace(/\n{3,}/g, '\n\n')}</ReactMarkdown>
                        )}
                      </div>
                      {!isLoading && msg.content && (
                        <div style={{ paddingLeft: '38px', marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <button onClick={() => handleCopy(msg.content, index)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#666' }}>
                            {copiedMessageIndex === index ? <svg width="16" height="16" viewBox="0 0 24 24" fill="#22c55e"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"></path></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="#666"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"></path></svg>}
                          </button>
                          {index === messages.length - 1 && (
                            <button onClick={handleRegenerate} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#666' }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="#666"><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"></path></svg>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
            <div style={{ flexShrink: 0, background: '#fff', borderTop: '1px solid #eee', padding: '10px 20px', boxShadow: '0 -2px 8px rgba(0,0,0,0.05)' }}>
              {selectionContext && (
                <div style={{ background: '#f9f9f9', padding: '10px', borderRadius: '8px', marginBottom: '10px', fontSize: '12px', color: '#666', maxHeight: '100px', overflowY: 'auto', position: 'relative' }}>
                  <button onClick={() => setSelectionContext('')} style={{ position: 'absolute', top: '5px', right: '5px', background:'none', border:'none', fontSize:'14px', cursor:'pointer', color:'#999' }}>&times;</button>
                  <strong>您选择的文本:</strong>
                  <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', margin: '5px 0 0' }}>{selectionContext}</p>
                </div>
              )}
              {!isLoading && messages.length <= 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'center', paddingBottom: '10px' }}>
                  {["这个合约是做什么的？", "它安全吗？有什么风险？", "解释一下关键函数"].map((q) => (
                    <button key={q} onClick={() => handleSendMessage(q)} style={{ background: '#f0f2f5', color: '#333', border: '1px solid #e0e0e0', borderRadius: '20px', padding: '6px 12px', fontSize: '13px', cursor: 'pointer' }}>{q}</button>
                  ))}
                </div>
              )}
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <textarea value={currentMessage} onChange={(e) => setCurrentMessage(e.target.value)} placeholder="输入消息..." onFocus={() => setIsTextareaFocused(true)} onBlur={() => setIsTextareaFocused(false)} onKeyPress={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }} rows="3" style={{ width: '100%', padding: '10px 40px 10px 12px', border: '1px solid', borderColor: isTextareaFocused ? '#6C5CE7' : '#ddd', borderRadius: '12px', resize: 'none', fontSize: '14px', background: '#fff', color: '#333', outline: 'none', lineHeight: '1.5' }} />
                <div style={{ position: 'absolute', right: '12px', bottom: '10px' }}>
                  <button onClick={() => handleSendMessage()} disabled={isLoading || !currentMessage.trim()} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', opacity: (isLoading || !currentMessage.trim()) ? 0.5 : 1 }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="#6C5CE7"><path d="M3.4 20.4l17.4-8.4c.8-.4.8-1.6 0-2L3.4 1.6c-.6-.3-1.4.1-1.4.8l.1 6.3c0 .5.4.9.9.9h6.6c.6 0 1 .4 1 1s-.4 1-1 1H3.1c-.5 0-.9.4-.9.9l-.1 6.3c0 .7.8 1.1 1.4.8z"></path></svg>
                  </button>
                </div>
              </div>
            </div>
          </>
        ) : contractAddress && contractType ? (
          <div style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: '24px', height: '100%' }}>
            <h3 style={{ fontSize: '24px', fontWeight: 'bold', color: '#6C5CE7', marginBottom: '8px' }}>SUI 链上助手</h3>
            <p style={{ fontSize: '16px', color: '#333', lineHeight: '1.6', marginBottom: '24px' }}>用一句话，看懂 Sui 上的合约、交易和账户</p>
            <div style={{ background: '#fff', border: '1px solid #eee', borderRadius: '8px', padding: '16px', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
              <h4 style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px', color: '#333' }}>{contractType === 'package' ? '合约地址' : contractType === 'tx' ? '交易哈希' : '账户地址'}</h4>
              <div style={{ background: '#fff', border: '1px solid #ddd', borderRadius: '6px', padding: '12px', fontFamily: 'monospace', fontSize: '14px', lineHeight: '1.5', wordBreak: 'break-all', marginBottom: '8px' }}>{contractAddress}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#666' }}>
                <span>网络:</span>
                <span style={{ background: network === 'mainnet' ? '#e6f7ff' : network === 'testnet' ? '#fff2cc' : '#f9e79f', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>{network}</span>
              </div>
            </div>
            {error && <p style={{ color: 'red', padding: '0 20px', marginBottom: '16px' }}>错误: {error}</p>}
            <button onClick={handleAnalyze} disabled={isLoading} style={{ padding: '14px 20px', backgroundColor: '#6C5CE7', color: 'white', border: 'none', borderRadius: '8px', fontSize: '18px', fontWeight: 'bold', cursor: isLoading ? 'not-allowed' : 'pointer', transition: 'background-color 0.2s ease', boxShadow: '0 4px 8px rgba(108, 92, 231, 0.2)', width: '100%', textAlign: 'center' }}>
              {isLoading ? '分析中...' : `分析${contractType === 'package' ? '合约' : contractType === 'tx' ? '交易' : '账户'}`}
            </button>
            <div style={{ fontSize: '13px', color: '#999', borderTop: '1px solid #eee', paddingTop: '16px', lineHeight: '1.6', textAlign: 'center', marginTop: 'auto' }}>
              <p style={{ marginBottom: '8px' }}>本插件不存储私钥 · 不请求签名权限 · 所有数据来自公开链上信息。</p>
              <p style={{ fontSize: '12px', color: '#666' }}>小贴士：点击上方按钮即可开始分析。</p>
            </div>
          </div>
        ) : (
          <div style={{ padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: '24px', height: '100%' }}>
            <h3 style={{ fontSize: '24px', fontWeight: 'bold', color: '#6C5CE7', marginBottom: '8px' }}>SUI 链上助手</h3>
            <p style={{ fontSize: '16px', color: '#333', lineHeight: '1.6' }}>
              用一句话，看懂 Sui 上的合约、交易和账户
            </p>

            {/* 功能卡片区域 */}
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              flexWrap: 'wrap', 
              gap: '16px',
              padding: '16px 0'
            }}>
              {[ 
                {
                  icon: <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#6C5CE7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>,
                  title: '合约解读',
                  desc: 'AI 告诉你：这个合约能做什么？安全吗？'
                },
                {
                  icon: <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#6C5CE7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>,
                  title: '交易解析',
                  desc: 'AI 告诉你：这笔交易花了多少 Gas？授权了什么？'
                },
                {
                  icon: <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#6C5CE7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="5"></circle><path d="M3 21v-2a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v2"></path></svg>,
                  title: '账户洞察',
                  desc: 'AI 告诉你：我有哪些资产？授权过哪些项目？'
                }
              ].map((item, index) => (
                <div 
                  key={index}
                  style={{
                    textAlign: 'center',
                    flex: '1 1 calc(33% - 16px)',
                    padding: '16px',
                    border: '1px solid #eee',
                    borderRadius: '8px',
                    backgroundColor: '#fff',
                    transition: 'transform 0.2s ease',
                    cursor: 'pointer',
                    minWidth: '120px'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
                  onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                >
                  <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'center' }}>{item.icon}</div>
                  <h4 style={{ fontWeight: 'bold', marginBottom: '8px', fontSize: '16px' }}>{item.title}</h4>
                  <p style={{ fontSize: '14px', color: '#666', lineHeight: '1.5' }}>{item.desc}</p>
                </div>
              ))}
            </div>

            {/* 使用指引 */}
            <div style={{ 
              padding: '20px', 
              border: '1px solid #eee', 
              borderRadius: '8px',
              backgroundColor: '#fff'
            }}>
              <h4 style={{ fontSize: '18px', fontWeight: 'bold', marginBottom: '12px', color: '#333' }}>使用指引：</h4>
              <ol style={{ paddingLeft: '20px', lineHeight: '1.8', fontSize: '15px', color: '#333' }}>
                <li style={{ marginBottom: '12px' }}>
                  1. 打开 <a href="https://suiscan.xyz" target="_blank" rel="noopener noreferrer" style={{ color: '#6C5CE7', textDecoration: 'underline' }}>SuiScan</a> 或 <a href="https://suivision.xyz" target="_blank" rel="noopener noreferrer" style={{ color: '#6C5CE7', textDecoration: 'underline' }}>Sui Vision</a>
                </li>
                <li style={{ marginBottom: '12px' }}>
                  2. 进入任意 <strong>「合约」</strong>、<strong>「交易」</strong> 或 <strong>「账户」</strong> 详情页
                </li>
                <li style={{ marginBottom: '12px' }}>
                  3. 点击浏览器插件图标 → 自动分析当前页面内容
                  <span style={{ fontSize: '13px', color: '#999', display: 'block', marginTop: '6px' }}>
                    无需手动输入，插件自动识别！
                  </span>
                </li>
              </ol>
            </div>

            {/* 底部说明 */}
            <div style={{ 
              fontSize: '13px', 
              color: '#999', 
              borderTop: '1px solid #eee', 
              paddingTop: '16px', 
              lineHeight: '1.6',
              textAlign: 'center',
              marginTop: 'auto'
            }}>
              <p style={{ marginBottom: '8px' }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#999" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ verticalAlign: 'middle', marginRight: '5px' }}><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
                本插件不存储私钥 · 不请求签名权限 · 所有数据来自公开链上信息。
              </p>
              <p style={{ marginBottom: '8px' }}>
                版本号: v1.0.1 | <a href="#" style={{ color: '#999', textDecoration: 'none' }}>遇到问题？查看帮助</a>
              </p>
              <p style={{ fontSize: '12px', color: '#666' }}>
                小贴士：本插件专为 SuiScan / Sui Vision 设计，在这些页面打开时可自动分析当前内容。
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SidePanel;