from fastapi import FastAPI, APIRouter, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import json
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict
import uuid
from datetime import datetime, timezone
from collections import defaultdict

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# WebSocket connection manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: Dict[str, WebSocket] = {}
        self.user_locations: Dict[str, dict] = {}

    async def connect(self, websocket: WebSocket, user_id: str):
        await websocket.accept()
        self.active_connections[user_id] = websocket

    def disconnect(self, user_id: str):
        if user_id in self.active_connections:
            del self.active_connections[user_id]
        if user_id in self.user_locations:
            del self.user_locations[user_id]

    async def send_personal_message(self, message: str, user_id: str):
        if user_id in self.active_connections:
            await self.active_connections[user_id].send_text(message)

    async def broadcast(self, message: str):
        for connection in self.active_connections.values():
            await connection.send_text(message)

    async def broadcast_location_update(self, user_data: dict):
        # Prepare user data for JSON serialization
        serializable_data = prepare_for_mongo(user_data)
        message = json.dumps({
            "type": "location_update",
            "data": serializable_data
        })
        await self.broadcast(message)

manager = ConnectionManager()

# Define Models
class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    whatsapp: str
    instagram_username: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    last_updated: Optional[datetime] = None
    is_online: bool = False

class UserCreate(BaseModel):
    whatsapp: str
    instagram_username: str

class LocationUpdate(BaseModel):
    user_id: str
    latitude: float
    longitude: float

# Helper function to prepare data for MongoDB
def prepare_for_mongo(data):
    if isinstance(data, dict):
        if 'last_updated' in data and isinstance(data['last_updated'], datetime):
            data['last_updated'] = data['last_updated'].isoformat()
    elif hasattr(data, 'dict'):
        data_dict = data.dict()
        if 'last_updated' in data_dict and isinstance(data_dict['last_updated'], datetime):
            data_dict['last_updated'] = data_dict['last_updated'].isoformat()
        return data_dict
    return data

def parse_from_mongo(item):
    # Remove MongoDB's _id field to avoid ObjectId serialization issues
    if '_id' in item:
        del item['_id']
    
    if isinstance(item.get('last_updated'), str):
        try:
            item['last_updated'] = datetime.fromisoformat(item['last_updated'])
        except:
            item['last_updated'] = None
    return item

# Routes
@api_router.get("/")
async def root():
    return {"message": "LocaConnect API - Real-time Location Sharing"}

@api_router.post("/users", response_model=User)
async def create_user(user_data: UserCreate):
    user_dict = user_data.dict()
    user_obj = User(**user_dict)
    
    # Check if user already exists
    existing_user = await db.users.find_one({"whatsapp": user_obj.whatsapp})
    if existing_user:
        existing_user = parse_from_mongo(existing_user)
        return User(**existing_user)
    
    user_dict = prepare_for_mongo(user_obj)
    await db.users.insert_one(user_dict)
    return user_obj

@api_router.get("/users", response_model=List[User])
async def get_users():
    users = await db.users.find().to_list(1000)
    return [User(**parse_from_mongo(user)) for user in users]

@api_router.get("/users/online", response_model=List[User])
async def get_online_users():
    users = await db.users.find({"is_online": True}).to_list(1000)
    return [User(**parse_from_mongo(user)) for user in users]

@api_router.post("/location/update")
async def update_location(location: LocationUpdate):
    user = await db.users.find_one({"id": location.user_id})
    if not user:
        return {"error": "User not found"}
    
    update_data = {
        "latitude": location.latitude,
        "longitude": location.longitude,
        "last_updated": datetime.now(timezone.utc).isoformat(),
        "is_online": True
    }
    
    await db.users.update_one(
        {"id": location.user_id},
        {"$set": update_data}
    )
    
    # Broadcast location update to all connected users
    updated_user = await db.users.find_one({"id": location.user_id})
    updated_user = parse_from_mongo(updated_user)
    await manager.broadcast_location_update(updated_user)
    
    return {"message": "Location updated successfully"}

@api_router.get("/users/{user_id}", response_model=User)
async def get_user(user_id: str):
    user = await db.users.find_one({"id": user_id})
    if not user:
        return {"error": "User not found"}
    user = parse_from_mongo(user)
    return User(**user)

# WebSocket endpoint
@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: str):
    await manager.connect(websocket, user_id)
    
    # Mark user as online
    await db.users.update_one(
        {"id": user_id},
        {"$set": {"is_online": True}}
    )
    
    try:
        while True:
            data = await websocket.receive_text()
            message = json.loads(data)
            
            if message.get("type") == "location_update":
                location_data = message.get("data")
                await update_location(LocationUpdate(
                    user_id=user_id,
                    latitude=location_data["latitude"],
                    longitude=location_data["longitude"]
                ))
            
    except WebSocketDisconnect:
        manager.disconnect(user_id)
        # Mark user as offline
        await db.users.update_one(
            {"id": user_id},
            {"$set": {"is_online": False}}
        )

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()