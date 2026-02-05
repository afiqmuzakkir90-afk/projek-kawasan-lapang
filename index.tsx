
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI, Type, Modality, LiveServerMessage } from "@google/genai";
import Papa from 'papaparse';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, AreaChart, Area
} from 'recharts';
import { 
  BarChart3, 
  FileText, 
  MapPin, 
  PieChart as PieIcon, 
  TrendingUp, 
  Info, 
  Upload, 
  MessageSquare,
  AlertCircle,
  Download,
  Database,
  Search,
  ChevronRight,
  Maximize2,
  Mic,
  MicOff,
  Volume2,
  Sparkles,
  Zap,
  Target,
  Users
} from 'lucide-react';

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Constants
const COLORS = ['#059669', '#0284c7', '#7c3aed', '#db2777', '#ea580c', '#d97706', '#64748b', '#2563eb'];

// Audio Utilities for Live API
function encode(bytes: Uint8Array) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decode(base64: string) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

interface ParkData {
  Tahun: string;
  'Jenis Taman': string;
  'Senarai Taman Wilayah': string;
  Negeri: string;
  Daerah: string;
  Parlimen: string;
  PBT: string;
  Latitud: string;
  Longitud: string;
  'Keluasan (Ekar)': string;
  'Status Projek': string;
  Pelaksana: string;
}

const SAMPLE_DATA = [
  { Tahun: "2023", "Jenis Taman": "Taman Bandar", Negeri: "Selangor", "Keluasan (Ekar)": "50.5", "Status Projek": "Siap", PBT: "MBPJ" },
  { Tahun: "2023", "Jenis Taman": "Taman Kejiranan", Negeri: "Selangor", "Keluasan (Ekar)": "12.2", "Status Projek": "Siap", PBT: "MBSA" },
  { Tahun: "2022", "Jenis Taman": "Taman Wilayah", Negeri: "Kuala Lumpur", "Keluasan (Ekar)": "120.0", "Status Projek": "Siap", PBT: "DBKL" },
  { Tahun: "2023", "Jenis Taman": "Taman Tempatan", Negeri: "Johor", "Keluasan (Ekar)": "25.0", "Status Projek": "Dalam Pembinaan", PBT: "MBJB" },
  { Tahun: "2022", "Jenis Taman": "Taman Bandar", Negeri: "Pulau Pinang", "Keluasan (Ekar)": "45.8", "Status Projek": "Siap", PBT: "MBPP" },
  { Tahun: "2023", "Jenis Taman": "Taman Kejiranan", Negeri: "Perak", "Keluasan (Ekar)": "8.5", "Status Projek": "Siap", PBT: "MBI" },
  { Tahun: "2023", "Jenis Taman": "Taman Bandar", Negeri: "Melaka", "Keluasan (Ekar)": "30.0", "Status Projek": "Siap", PBT: "MBMB" },
  { Tahun: "2021", "Jenis Taman": "Taman Wilayah", Negeri: "Pahang", "Keluasan (Ekar)": "85.0", "Status Projek": "Siap", PBT: "MBK" },
  { Tahun: "2023", "Jenis Taman": "Taman Bandar", Negeri: "Selangor", "Keluasan (Ekar)": "40.0", "Status Projek": "Siap", PBT: "MPKj" },
  { Tahun: "2022", "Jenis Taman": "Taman Kejiranan", Negeri: "Selangor", "Keluasan (Ekar)": "15.0", "Status Projek": "Dalam Pembinaan", PBT: "MPS" },
];

const App = () => {
  const [data, setData] = useState<ParkData[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [insight, setInsight] = useState<string>("");
  const [chatMessage, setChatMessage] = useState("");
  const [chatHistory, setChatHistory] = useState<{role: 'user' | 'ai', text: string}[]>([]);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [isLiveMode, setIsLiveMode] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Live API Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const outAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const sessionPromiseRef = useRef<any>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setIsLoading(true);
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          setData(results.data as ParkData[]);
          setIsLoading(false);
          generateAutomatedInsight(results.data as ParkData[]);
        }
      });
    }
  };

  const useSampleData = () => {
    setData(SAMPLE_DATA as unknown as ParkData[]);
    generateAutomatedInsight(SAMPLE_DATA as unknown as ParkData[]);
  };

  const summarizeData = (raw: ParkData[]) => {
    const totalParks = raw.length;
    const totalArea = raw.reduce((acc, curr) => acc + (parseFloat(curr['Keluasan (Ekar)']) || 0), 0);
    
    const stateCount: Record<string, number> = {};
    const typeCount: Record<string, number> = {};
    const stateArea: Record<string, number> = {};

    raw.forEach(item => {
      const state = item.Negeri || 'N/A';
      const type = item['Jenis Taman'] || 'N/A';
      const area = parseFloat(item['Keluasan (Ekar)']) || 0;

      stateCount[state] = (stateCount[state] || 0) + 1;
      typeCount[type] = (typeCount[type] || 0) + 1;
      stateArea[state] = (stateArea[state] || 0) + area;
    });

    const topState = Object.entries(stateCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';
    const topType = Object.entries(typeCount).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';

    return {
      totalParks,
      totalArea,
      topState,
      topType,
      stateCount,
      typeCount,
      stateArea
    };
  };

  const generateAutomatedInsight = async (currentData: ParkData[]) => {
    setIsProcessingAI(true);
    try {
      const summary = summarizeData(currentData);
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Analisis data taman awam berikut dan berikan ringkasan eksekutif strategik dalam Bahasa Melayu.
        
        Data Ringkasan:
        - Jumlah Taman: ${summary.totalParks}
        - Jumlah Keluasan: ${summary.totalArea.toFixed(2)} ekar
        - Negeri Paling Banyak: ${summary.topState}
        - Jenis Taman Dominan: ${summary.topType}
        
        Sila berikan insight tentang taburan taman, keperluan pembangunan masa hadapan, dan ulasan tentang kelestarian bandar berdasarkan data ini.`,
        config: {
          systemInstruction: "Anda adalah Pakar Analisis Data Taman Awam Malaysia. Gunakan Bahasa Melayu profesional."
        }
      });
      setInsight(response.text || "Gagal menjana insight.");
    } catch (error) {
      console.error(error);
      setInsight("Ralat berlaku semasa menghubungi pakar AI.");
    } finally {
      setIsProcessingAI(false);
    }
  };

  const startLiveAgent = async () => {
    if (isLiveMode) {
      stopLiveAgent();
      return;
    }

    try {
      setIsLiveMode(true);
      setIsMicActive(true);
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      outAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      
      const summary = summarizeData(data);
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            const source = audioContextRef.current!.createMediaStreamSource(stream);
            const scriptProcessor = audioContextRef.current!.createScriptProcessor(4096, 1, 1);
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const l = inputData.length;
              const int16 = new Int16Array(l);
              for (let i = 0; i < l; i++) {
                int16[i] = inputData[i] * 32768;
              }
              const pcmBlob = {
                data: encode(new Uint8Array(int16.buffer)),
                mimeType: 'audio/pcm;rate=16000',
              };
              sessionPromise.then(session => session.sendRealtimeInput({ media: pcmBlob }));
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(audioContextRef.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio && outAudioContextRef.current) {
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outAudioContextRef.current.currentTime);
              const audioBuffer = await decodeAudioData(decode(base64Audio), outAudioContextRef.current, 24000, 1);
              const source = outAudioContextRef.current.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(outAudioContextRef.current.destination);
              source.addEventListener('ended', () => sourcesRef.current.delete(source));
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += audioBuffer.duration;
              sourcesRef.current.add(source);
            }
            if (message.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => s.stop());
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
            }
          },
          onclose: () => setIsLiveMode(false),
          onerror: () => setIsLiveMode(false),
        },
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
          systemInstruction: `Anda adalah Ajen Pakar Analisis Data Taman Awam Malaysia. 
          Anda mempunyai akses kepada data berikut: 
          - Jumlah Taman: ${summary.totalParks}
          - Jumlah Keluasan: ${summary.totalArea.toFixed(2)} ekar
          - Negeri Utama: ${summary.topState}
          - Jenis Dominan: ${summary.topType}
          Bercakap dalam Bahasa Melayu yang sopan, profesional, dan membantu. Beri insight tentang perancangan bandar dan kelestarian hijau.`
        }
      });
      sessionPromiseRef.current = sessionPromise;
    } catch (err) {
      console.error("Live Agent Error:", err);
      setIsLiveMode(false);
    }
  };

  const stopLiveAgent = () => {
    setIsLiveMode(false);
    setIsMicActive(false);
    if (audioContextRef.current) audioContextRef.current.close();
    if (outAudioContextRef.current) outAudioContextRef.current.close();
    sessionPromiseRef.current?.then((session: any) => session.close());
  };

  const handleChat = async (presetMsg?: string) => {
    const msg = presetMsg || chatMessage;
    if (!msg.trim()) return;
    
    setChatHistory(prev => [...prev, { role: 'user', text: msg }]);
    if (!presetMsg) setChatMessage("");
    setIsProcessingAI(true);

    try {
      const summary = JSON.stringify(summarizeData(data));
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Konteks Data Taman Awam Malaysia: ${summary}. Soalan Pengguna: ${msg}`,
        config: {
          systemInstruction: "Anda adalah Pakar Analisis Data Taman Awam Malaysia. Jawab soalan pengguna dengan data yang diberikan secara profesional dan mendalam."
        }
      });
      setChatHistory(prev => [...prev, { role: 'ai', text: response.text || "Maaf, saya tidak dapat menjawab soalan itu." }]);
    } catch (error) {
      setChatHistory(prev => [...prev, { role: 'ai', text: "Ralat teknikal berlaku." }]);
    } finally {
      setIsProcessingAI(false);
    }
  };

  const chartDataStates = useMemo(() => {
    const summary = summarizeData(data);
    return Object.entries(summary.stateCount).map(([name, value]) => ({ name, value }));
  }, [data]);

  const chartDataTypes = useMemo(() => {
    const summary = summarizeData(data);
    return Object.entries(summary.typeCount).map(([name, value]) => ({ name, value }));
  }, [data]);

  const chartDataArea = useMemo(() => {
    const summary = summarizeData(data);
    return Object.entries(summary.stateArea).map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }));
  }, [data]);

  if (data.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] p-6">
        <div className="max-w-2xl w-full text-center space-y-8 bg-white p-12 rounded-3xl shadow-xl border border-gray-100">
          <div className="flex justify-center">
            <div className="p-4 bg-emerald-50 rounded-2xl relative">
              <Database className="w-16 h-16 text-emerald-600" />
              <div className="absolute -top-1 -right-1 bg-emerald-500 text-white p-1.5 rounded-full shadow-lg">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <h1 className="text-4xl font-bold text-gray-900 tracking-tight">
              Ajen Analisis Data Taman Awam
            </h1>
            <p className="text-gray-500 text-lg leading-relaxed">
              Selamat datang ke sistem analisis pintar. Sila muat naik fail <code className="bg-gray-100 px-2 py-1 rounded text-emerald-700 font-medium">BILANGAN_TAMAN_AWAM_JLN.csv</code>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 px-8 py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold transition-all shadow-lg shadow-emerald-200"
            >
              <Upload className="w-5 h-5" />
              Muat Naik CSV
            </button>
            <button 
              onClick={useSampleData}
              className="flex items-center justify-center gap-2 px-8 py-4 bg-white border-2 border-emerald-100 text-emerald-700 hover:bg-emerald-50 rounded-xl font-semibold transition-all"
            >
              <Database className="w-5 h-5" />
              Guna Data Contoh
            </button>
          </div>

          <input type="file" ref={fileInputRef} className="hidden" accept=".csv" onChange={handleFileUpload} />
        </div>
      </div>
    );
  }

  const summary = summarizeData(data);

  return (
    <div className="min-h-screen bg-[#f1f5f9] flex flex-col">
      {/* Top Navbar */}
      <nav className="sticky top-0 z-50 bg-white border-b border-gray-200 px-6 py-4 flex justify-between items-center shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-emerald-600 rounded-lg flex items-center justify-center text-white shadow-md">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900 leading-tight">Dashboard Ajen AI</h1>
            <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">Analisis Perancangan Hijau Malaysia</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={startLiveAgent}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold transition-all shadow-sm ${
              isLiveMode 
              ? 'bg-red-500 text-white animate-pulse' 
              : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
            }`}
          >
            {isLiveMode ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            {isLiveMode ? 'Tamatkan Sesi' : 'Bercakap dengan Pakar'}
          </button>
          <div className="h-8 w-[1px] bg-gray-200 mx-2"></div>
          <button onClick={() => setData([])} className="text-sm text-gray-400 hover:text-red-600 font-medium px-2 transition-colors">
            Reset
          </button>
        </div>
      </nav>

      {/* Live Visualizer Overlay */}
      {isLiveMode && (
        <div className="fixed inset-0 z-[60] bg-emerald-900/90 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="max-w-md w-full text-center space-y-8">
            <div className="relative inline-block">
              <div className="w-32 h-32 bg-emerald-500 rounded-full flex items-center justify-center animate-pulse shadow-2xl shadow-emerald-400/50">
                <Users className="w-16 h-16 text-white" />
              </div>
              <div className="absolute inset-0 border-4 border-emerald-400 rounded-full animate-ping opacity-25"></div>
            </div>
            <div className="space-y-4">
              <h2 className="text-3xl font-bold text-white">Sesi Suara Pakar</h2>
              <p className="text-emerald-100 text-lg opacity-80 italic">
                "Sedang mendengar... Sila tanya apa-apa tentang perancangan taman awam."
              </p>
            </div>
            <div className="flex justify-center gap-4">
              <div className="h-12 flex items-center gap-1">
                {[...Array(12)].map((_, i) => (
                  <div 
                    key={i} 
                    className="w-1 bg-emerald-400 rounded-full animate-[bounce_1s_infinite]" 
                    style={{ animationDelay: `${i * 0.1}s`, height: `${Math.random() * 100}%` }}
                  ></div>
                ))}
              </div>
            </div>
            <button 
              onClick={stopLiveAgent}
              className="px-10 py-4 bg-white text-emerald-900 rounded-full font-bold hover:bg-emerald-50 transition-all shadow-xl"
            >
              Tamatkan Perbualan
            </button>
          </div>
        </div>
      )}

      <main className="max-w-[1600px] mx-auto p-6 space-y-6 flex-1 w-full">
        {/* Key Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <MetricCard title="Total Parks" value={summary.totalParks} icon={<FileText />} color="text-blue-600" bgColor="bg-blue-50" />
          <MetricCard title="Total Area (Acres)" value={summary.totalArea.toFixed(2)} icon={<Maximize2 />} color="text-emerald-600" bgColor="bg-emerald-50" />
          <MetricCard title="Leading State" value={summary.topState} icon={<MapPin />} color="text-purple-600" bgColor="bg-purple-50" />
          <MetricCard title="Primary Type" value={summary.topType} icon={<PieIcon />} color="text-amber-600" bgColor="bg-amber-50" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Content Area */}
          <div className="lg:col-span-8 space-y-6">
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
              <h2 className="text-lg font-bold mb-6 flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-emerald-600" />
                Analisis Taburan Geografi
              </h2>
              <div className="h-[400px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartDataStates} margin={{ bottom: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" angle={-45} textAnchor="end" interval={0} tick={{fontSize: 10}} />
                    <YAxis />
                    <Tooltip cursor={{fill: '#f8fafc'}} contentStyle={{borderRadius: '8px', border: 'none'}} />
                    <Bar dataKey="value" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
                <h2 className="text-lg font-bold mb-6">Kategori Taman</h2>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={chartDataTypes} innerRadius={60} outerRadius={100} paddingAngle={5} dataKey="value">
                        {chartDataTypes.map((_, index) => <Cell key={index} fill={COLORS[index % COLORS.length]} />)}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
                <h2 className="text-lg font-bold mb-6">Skala Keluasan</h2>
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartDataArea}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" hide />
                      <YAxis />
                      <Tooltip />
                      <Area type="monotone" dataKey="value" stroke="#0284c7" fill="#0284c7" fillOpacity={0.1} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          {/* AI Sidebar */}
          <div className="lg:col-span-4 space-y-6">
            {/* Agent Shortcuts */}
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 space-y-4">
              <h3 className="font-bold text-gray-900 flex items-center gap-2">
                <Target className="w-5 h-5 text-emerald-600" />
                Tugasan Ajen AI
              </h3>
              <div className="grid grid-cols-1 gap-2">
                <ShortcutBtn 
                  icon={<Target className="w-4 h-4" />} 
                  label="Kenalpasti Kawasan Kurang Taman" 
                  onClick={() => handleChat("Kawasan manakah yang memerlukan lebih banyak taman awam berdasarkan data ini?")} 
                />
                <ShortcutBtn 
                  icon={<TrendingUp className="w-4 h-4" />} 
                  label="Analisis Trend Pertumbuhan" 
                  onClick={() => handleChat("Apakah trend pembangunan taman dari tahun ke tahun?")} 
                />
                <ShortcutBtn 
                  icon={<Users className="w-4 h-4" />} 
                  label="Analisis Kepadatan PBT" 
                  onClick={() => handleChat("PBT manakah yang paling aktif dalam penyelenggaraan taman?")} 
                />
              </div>
            </div>

            {/* AI Insights Card */}
            <div className="bg-emerald-900 text-white p-6 rounded-2xl shadow-xl relative overflow-hidden">
              <div className="relative z-10 space-y-4">
                <div className="flex items-center gap-2 text-emerald-300">
                  <Sparkles className="w-5 h-5" />
                  <span className="text-xs font-bold uppercase tracking-wider">Insight Strategik</span>
                </div>
                {isProcessingAI ? (
                  <div className="animate-pulse space-y-2">
                    <div className="h-4 bg-emerald-800 rounded w-full"></div>
                    <div className="h-4 bg-emerald-800 rounded w-5/6"></div>
                  </div>
                ) : (
                  <div className="text-sm leading-relaxed prose prose-invert overflow-y-auto max-h-[300px] custom-scrollbar">
                    {insight || "Sila jana analisis untuk melihat insight strategik."}
                  </div>
                )}
                {!insight && !isProcessingAI && (
                  <button onClick={() => generateAutomatedInsight(data)} className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 rounded-lg text-sm font-bold transition-all">
                    Jana Analisis AI
                  </button>
                )}
              </div>
              <div className="absolute -bottom-8 -right-8 w-32 h-32 bg-emerald-400 opacity-10 blur-2xl rounded-full"></div>
            </div>

            {/* Mini Chat */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 flex flex-col h-[500px]">
              <div className="p-4 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
                <span className="font-bold text-sm">Sembang Pintar</span>
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
                  <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-tighter">Expert Active</span>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/30">
                {chatHistory.map((chat, idx) => (
                  <div key={idx} className={`flex ${chat.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-xs ${
                      chat.role === 'user' ? 'bg-emerald-600 text-white rounded-tr-none' : 'bg-white border text-gray-700 rounded-tl-none shadow-sm'
                    }`}>
                      {chat.text}
                    </div>
                  </div>
                ))}
                {isProcessingAI && <div className="text-[10px] text-gray-400 italic">Pakar sedang menaip...</div>}
              </div>
              <div className="p-3 border-t bg-white rounded-b-2xl">
                <div className="flex gap-2">
                  <input 
                    type="text" 
                    value={chatMessage} 
                    onChange={e => setChatMessage(e.target.value)} 
                    onKeyDown={e => e.key === 'Enter' && handleChat()} 
                    placeholder="Tanya sesuatu..." 
                    className="flex-1 text-xs border border-gray-200 rounded-lg px-3 py-2 outline-none focus:ring-1 focus:ring-emerald-500" 
                  />
                  <button onClick={() => handleChat()} className="p-2 bg-emerald-600 text-white rounded-lg"><ChevronRight size={16}/></button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="py-6 px-6 bg-white border-t text-center text-xs text-gray-400">
        &copy; {new Date().getFullYear()} Pakar Analisis Data Taman Awam Malaysia • Diperkasa oleh Gemini AI
      </footer>
    </div>
  );
};

const MetricCard = ({ title, value, icon, color, bgColor }: any) => (
  <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4">
    <div className={`p-4 rounded-xl ${bgColor} ${color}`}>{icon}</div>
    <div>
      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">{title}</p>
      <h3 className="text-xl font-bold text-gray-900">{value}</h3>
    </div>
  </div>
);

const ShortcutBtn = ({ icon, label, onClick }: any) => (
  <button 
    onClick={onClick}
    className="flex items-center gap-3 px-4 py-3 bg-gray-50 hover:bg-emerald-50 hover:text-emerald-700 rounded-xl text-left text-xs font-medium text-gray-600 transition-all border border-transparent hover:border-emerald-100"
  >
    <div className="p-1.5 bg-white rounded-lg shadow-sm">{icon}</div>
    {label}
  </button>
);

const container = document.getElementById('root');
const root = createRoot(container!);
root.render(<App />);
