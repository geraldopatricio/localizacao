import React, { useState, useEffect, useRef } from 'react';
import Map, { Marker, Popup } from 'react-map-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { MapPin, Users, Phone, Instagram, Navigation, Wifi, WifiOff, MessageCircle, Check, X } from 'lucide-react';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Badge } from './components/ui/badge';
import { Separator } from './components/ui/separator';
import { toast } from 'sonner';
import axios from 'axios';
import './App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const MAPBOX_TOKEN = 'pk.eyJ1IjoicGF0cmljaW9tZWxvIiwiYSI6ImNqMzZocXN5bTAwMHcycW4xbDFldTRwZmgifQ.1FE9u3161-wNaMGRMv5OWA';

function App() {
  const [isRegistered, setIsRegistered] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedUsers, setSelectedUsers] = useState(new Set());
  const [showPopup, setShowPopup] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isOnline, setIsOnline] = useState(false);
  
  const [formData, setFormData] = useState({
    whatsapp: '',
    instagram_username: ''
  });
  
  const [viewState, setViewState] = useState({
    latitude: -23.5505,
    longitude: -46.6333,
    zoom: 10
  });
  
  const [userLocation, setUserLocation] = useState(null);
  const mapRef = useRef();
  const wsRef = useRef(null);
  const locationIntervalRef = useRef(null);

  // WebSocket connection
  const connectWebSocket = (userId) => {
    const wsUrl = BACKEND_URL.replace('https://', 'wss://').replace('http://', 'ws://');
    wsRef.current = new WebSocket(`${wsUrl}/ws/${userId}`);
    
    wsRef.current.onopen = () => {
      console.log('WebSocket conectado');
      setIsOnline(true);
    };
    
    wsRef.current.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'location_update') {
        updateUserInList(message.data);
      }
    };
    
    wsRef.current.onclose = () => {
      console.log('WebSocket desconectado');
      setIsOnline(false);
    };
    
    wsRef.current.onerror = (error) => {
      console.error('Erro WebSocket:', error);
      setIsOnline(false);
    };
  };

  // Update user in the list
  const updateUserInList = (updatedUser) => {
    setUsers(prevUsers => {
      const userIndex = prevUsers.findIndex(u => u.id === updatedUser.id);
      if (userIndex !== -1) {
        const newUsers = [...prevUsers];
        newUsers[userIndex] = updatedUser;
        return newUsers;
      } else {
        return [...prevUsers, updatedUser];
      }
    });
  };

  // Get current location
  const getCurrentLocation = () => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation não é suportada neste navegador'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          const location = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude
          };
          resolve(location);
        },
        (error) => {
          reject(error);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  };

  // Send location update
  const sendLocationUpdate = async (location) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'location_update',
        data: {
          latitude: location.latitude,
          longitude: location.longitude
        }
      }));
    }
  };

  // Start location tracking
  const startLocationTracking = () => {
    if (locationIntervalRef.current) {
      clearInterval(locationIntervalRef.current);
    }

    const updateLocation = async () => {
      try {
        const location = await getCurrentLocation();
        setUserLocation(location);
        await sendLocationUpdate(location);
      } catch (error) {
        console.error('Erro ao obter localização:', error);
        toast.error('Erro ao obter localização');
      }
    };

    // Update immediately
    updateLocation();
    
    // Then update every 30 seconds
    locationIntervalRef.current = setInterval(updateLocation, 30000);
  };

  // Handle form submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!formData.whatsapp || !formData.instagram_username) {
      toast.error('Por favor, preencha todos os campos');
      return;
    }

    try {
      const response = await axios.post(`${API}/users`, formData);
      setCurrentUser(response.data);
      setIsRegistered(true);
      
      // Connect WebSocket
      connectWebSocket(response.data.id);
      
      // Start location tracking
      startLocationTracking();
      
      toast.success('Usuário cadastrado com sucesso!');
    } catch (error) {
      console.error('Erro ao cadastrar usuário:', error);
      toast.error('Erro ao cadastrar usuário');
    }
  };

  // Fetch users
  const fetchUsers = async () => {
    try {
      const response = await axios.get(`${API}/users`);
      setUsers(response.data);
    } catch (error) {
      console.error('Erro ao buscar usuários:', error);
    }
  };

  // Focus on user location
  const focusOnUser = (user) => {
    if (user.latitude && user.longitude) {
      setViewState({
        ...viewState,
        latitude: user.latitude,
        longitude: user.longitude,
        zoom: 15
      });
      setSelectedUser(user);
      setShowPopup(true);
    }
  };

  // Open WhatsApp
  const openWhatsApp = (whatsapp) => {
    // Remove special characters and spaces from phone number
    const cleanPhone = whatsapp.replace(/\D/g, '');
    const whatsappUrl = `https://wa.me/${cleanPhone}`;
    window.open(whatsappUrl, '_blank');
  };

  // Toggle user selection
  const toggleUserSelection = (userId) => {
    const newSelected = new Set(selectedUsers);
    if (newSelected.has(userId)) {
      newSelected.delete(userId);
    } else {
      newSelected.add(userId);
    }
    setSelectedUsers(newSelected);
  };

  // Select all users
  const selectAllUsers = () => {
    const onlineUserIds = users.filter(u => u.is_online).map(u => u.id);
    setSelectedUsers(new Set(onlineUserIds));
  };

  // Deselect all users
  const deselectAllUsers = () => {
    setSelectedUsers(new Set());
  };

  useEffect(() => {
    if (isRegistered) {
      fetchUsers();
      const interval = setInterval(fetchUsers, 10000); // Update every 10 seconds
      return () => clearInterval(interval);
    }
  }, [isRegistered]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
      if (locationIntervalRef.current) {
        clearInterval(locationIntervalRef.current);
      }
    };
  }, []);

  if (!isRegistered) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 to-teal-100 flex items-center justify-center p-4">
        <Card className="w-full max-w-md shadow-xl border-0 bg-white/90 backdrop-blur-sm">
          <CardHeader className="text-center space-y-4 pb-6">
            <div className="mx-auto w-16 h-16 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-full flex items-center justify-center">
              <MapPin className="w-8 h-8 text-white" />
            </div>
            <div>
              <CardTitle className="text-2xl font-bold text-gray-900 mb-2">LocaConnect</CardTitle>
              <p className="text-gray-600 text-sm">Compartilhe sua localização em tempo real</p>
            </div>
          </CardHeader>
          
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <Phone className="w-4 h-4" />
                    WhatsApp
                  </label>
                  <Input
                    type="tel"
                    placeholder="(11) 99999-9999"
                    value={formData.whatsapp}
                    onChange={(e) => setFormData({...formData, whatsapp: e.target.value})}
                    className="border-gray-200 focus:border-emerald-500"
                  />
                </div>
                
                <div className="space-y-2">
                  <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <Instagram className="w-4 h-4" />
                    Instagram
                  </label>
                  <Input
                    type="text"
                    placeholder="@seu_username"
                    value={formData.instagram_username}
                    onChange={(e) => setFormData({...formData, instagram_username: e.target.value})}
                    className="border-gray-200 focus:border-emerald-500"
                  />
                </div>
              </div>
              
              <Button 
                type="submit" 
                className="w-full bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-medium py-3 rounded-lg transition-all duration-200 shadow-lg hover:shadow-xl"
              >
                <Navigation className="w-4 h-4 mr-2" />
                Compartilhar Localização
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="h-screen flex bg-gray-50">
      {/* Sidebar */}
      <div className={`${sidebarOpen ? 'w-80' : 'w-16'} transition-all duration-300 bg-white shadow-xl border-r border-gray-200 flex flex-col`}>
        <div className="p-4 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-lg flex items-center justify-center">
                <MapPin className="w-5 h-5 text-white" />
              </div>
              {sidebarOpen && (
                <div>
                  <h1 className="font-bold text-lg text-gray-900">LocaConnect</h1>
                  <div className="flex items-center gap-2">
                    {isOnline ? (
                      <Wifi className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <WifiOff className="w-3 h-3 text-red-500" />
                    )}
                    <span className={`text-xs ${isOnline ? 'text-emerald-600' : 'text-red-600'}`}>
                      {isOnline ? 'Online' : 'Offline'}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="text-gray-500 hover:text-gray-700"
            >
              <Users className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {sidebarOpen && (
          <div className="flex-1 overflow-y-auto p-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-gray-900">Usuários Online</h2>
                <Badge variant="secondary" className="bg-emerald-100 text-emerald-700">
                  {users.filter(u => u.is_online).length}
                </Badge>
              </div>
              
              {/* Selection Controls */}
              {users.filter(u => u.is_online).length > 0 && (
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={selectAllUsers}
                    className="flex-1 text-xs"
                  >
                    <Check className="w-3 h-3 mr-1" />
                    Marcar Todos
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={deselectAllUsers}
                    className="flex-1 text-xs"
                  >
                    <X className="w-3 h-3 mr-1" />
                    Desmarcar
                  </Button>
                </div>
              )}
              
              <Separator />
              
              <div className="space-y-2">
                {users.filter(u => u.is_online).map((user) => (
                  <Card 
                    key={user.id} 
                    className={`cursor-pointer transition-all duration-200 hover:shadow-md border ${
                      selectedUsers.has(user.id) 
                        ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200' 
                        : selectedUser?.id === user.id 
                        ? 'border-blue-500 bg-blue-50' 
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center gap-3">
                        {/* Selection Checkbox */}
                        <div 
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleUserSelection(user.id);
                          }}
                          className={`w-5 h-5 border-2 rounded flex items-center justify-center cursor-pointer transition-all ${
                            selectedUsers.has(user.id)
                              ? 'bg-emerald-500 border-emerald-500'
                              : 'border-gray-300 hover:border-emerald-400'
                          }`}
                        >
                          {selectedUsers.has(user.id) && (
                            <Check className="w-3 h-3 text-white" />
                          )}
                        </div>
                        
                        <div 
                          className="flex items-center gap-3 flex-1 min-w-0"
                          onClick={() => focusOnUser(user)}
                        >
                          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                            <span className="text-white font-medium text-sm">
                              {user.instagram_username.charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-gray-900 truncate">
                              @{user.instagram_username}
                            </p>
                            <p className="text-sm text-gray-500 truncate">
                              {user.whatsapp}
                            </p>
                            {user.last_updated && (
                              <p className="text-xs text-gray-400">
                                Atualizado: {new Date(user.last_updated).toLocaleTimeString()}
                              </p>
                            )}
                          </div>
                          {user.latitude && user.longitude && (
                            <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
                
                {selectedUsers.size > 0 && (
                  <div className="mt-4 p-3 bg-emerald-50 rounded-lg border border-emerald-200">
                    <p className="text-sm text-emerald-700 font-medium">
                      {selectedUsers.size} usuário(s) selecionado(s)
                    </p>
                  </div>
                )}
                
                {users.filter(u => u.is_online).length === 0 && (
                  <div className="text-center py-8 text-gray-500">
                    <Users className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                    <p>Nenhum usuário online</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Map */}
      <div className="flex-1 relative">
        <Map
          ref={mapRef}
          {...viewState}
          onMove={evt => setViewState(evt.viewState)}
          mapboxAccessToken={MAPBOX_TOKEN}
          style={{width: '100%', height: '100%'}}
          mapStyle="mapbox://styles/mapbox/streets-v11"
        >
          {/* User markers */}
          {users.filter(u => u.latitude && u.longitude).map((user) => (
            <Marker
              key={user.id}
              latitude={user.latitude}
              longitude={user.longitude}
              onClick={(e) => {
                e.originalEvent.stopPropagation();
                setSelectedUser(user);
                setShowPopup(true);
              }}
            >
              <div className={`w-6 h-6 rounded-full border-2 border-white cursor-pointer transition-all duration-200 hover:scale-110 shadow-lg ${
                user.id === currentUser?.id ? 'bg-emerald-500' : 'bg-blue-500'
              }`}>
                <div className="w-full h-full rounded-full flex items-center justify-center">
                  <span className="text-white text-xs font-bold">
                    {user.instagram_username.charAt(0).toUpperCase()}
                  </span>
                </div>
              </div>
            </Marker>
          ))}

          {/* Popup */}
          {selectedUser && showPopup && selectedUser.latitude && selectedUser.longitude && (
            <Popup
              latitude={selectedUser.latitude}
              longitude={selectedUser.longitude}
              onClose={() => setShowPopup(false)}
              closeButton={true}
              closeOnClick={false}
              offsetTop={-10}
            >
              <div className="p-4 min-w-[250px]">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                    <span className="text-white font-medium text-sm">
                      {selectedUser.instagram_username.charAt(0).toUpperCase()}
                    </span>
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">@{selectedUser.instagram_username}</p>
                    <p className="text-sm text-gray-600">{selectedUser.whatsapp}</p>
                  </div>
                </div>
                
                {selectedUser.last_updated && (
                  <p className="text-xs text-gray-500 mb-3">
                    Última atualização: {new Date(selectedUser.last_updated).toLocaleString()}
                  </p>
                )}
                
                {/* WhatsApp Button */}
                <Button
                  onClick={() => openWhatsApp(selectedUser.whatsapp)}
                  className="w-full bg-green-500 hover:bg-green-600 text-white font-medium py-2 rounded-lg transition-all duration-200 flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4" />
                  Abrir WhatsApp
                </Button>
              </div>
            </Popup>
          )}
        </Map>
      </div>
    </div>
  );
}

export default App;