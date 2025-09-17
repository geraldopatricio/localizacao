import requests
import sys
import json
from datetime import datetime
import uuid

class LocaConnectAPITester:
    def __init__(self, base_url="https://locaconnect-1.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tests_run = 0
        self.tests_passed = 0
        self.created_users = []

    def run_test(self, name, method, endpoint, expected_status, data=None, params=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}" if endpoint else f"{self.api_url}/"
        headers = {'Content-Type': 'application/json'}

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, params=params, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=10)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers, timeout=10)

            print(f"   Status Code: {response.status_code}")
            
            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    response_data = response.json()
                    print(f"   Response: {json.dumps(response_data, indent=2)[:200]}...")
                    return True, response_data
                except:
                    return True, {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_data = response.json()
                    print(f"   Error Response: {json.dumps(error_data, indent=2)}")
                except:
                    print(f"   Error Text: {response.text}")
                return False, {}

        except requests.exceptions.RequestException as e:
            print(f"❌ Failed - Network Error: {str(e)}")
            return False, {}
        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            return False, {}

    def test_health_check(self):
        """Test the health check endpoint"""
        success, response = self.run_test(
            "Health Check",
            "GET",
            "",
            200
        )
        return success

    def test_create_user(self, whatsapp, instagram_username):
        """Test user creation"""
        user_data = {
            "whatsapp": whatsapp,
            "instagram_username": instagram_username
        }
        
        success, response = self.run_test(
            "Create User",
            "POST",
            "users",
            200,  # Based on the code, it returns 200 for both new and existing users
            data=user_data
        )
        
        if success and 'id' in response:
            self.created_users.append(response)
            return response['id']
        return None

    def test_get_users(self):
        """Test getting all users"""
        success, response = self.run_test(
            "Get All Users",
            "GET",
            "users",
            200
        )
        
        if success:
            print(f"   Found {len(response)} users")
        return success

    def test_get_online_users(self):
        """Test getting online users"""
        success, response = self.run_test(
            "Get Online Users",
            "GET",
            "users/online",
            200
        )
        
        if success:
            print(f"   Found {len(response)} online users")
        return success

    def test_update_location(self, user_id):
        """Test location update"""
        location_data = {
            "user_id": user_id,
            "latitude": -23.5505,  # São Paulo coordinates
            "longitude": -46.6333
        }
        
        success, response = self.run_test(
            "Update Location",
            "POST",
            "location/update",
            200,
            data=location_data
        )
        return success

    def test_get_user_by_id(self, user_id):
        """Test getting a specific user by ID"""
        success, response = self.run_test(
            "Get User by ID",
            "GET",
            f"users/{user_id}",
            200
        )
        return success

def main():
    print("🚀 Starting LocaConnect API Tests")
    print("=" * 50)
    
    # Setup
    tester = LocaConnectAPITester()
    timestamp = datetime.now().strftime('%H%M%S')
    test_whatsapp = "(11) 99999-9999"
    test_instagram = f"testuser{timestamp}"

    # Test 1: Health Check
    print("\n📋 Test 1: Health Check")
    if not tester.test_health_check():
        print("❌ Health check failed - API may be down")
        return 1

    # Test 2: Create User
    print("\n📋 Test 2: Create User")
    user_id = tester.test_create_user(test_whatsapp, test_instagram)
    if not user_id:
        print("❌ User creation failed")
        return 1

    # Test 3: Get All Users
    print("\n📋 Test 3: Get All Users")
    if not tester.test_get_users():
        print("❌ Get users failed")

    # Test 4: Get Online Users
    print("\n📋 Test 4: Get Online Users")
    if not tester.test_get_online_users():
        print("❌ Get online users failed")

    # Test 5: Update Location
    print("\n📋 Test 5: Update Location")
    if not tester.test_update_location(user_id):
        print("❌ Location update failed")

    # Test 6: Get User by ID
    print("\n📋 Test 6: Get User by ID")
    if not tester.test_get_user_by_id(user_id):
        print("❌ Get user by ID failed")

    # Test 7: Create another user for testing
    print("\n📋 Test 7: Create Second User")
    user_id_2 = tester.test_create_user("(11) 88888-8888", f"testuser2_{timestamp}")
    if user_id_2:
        tester.test_update_location(user_id_2)

    # Print final results
    print("\n" + "=" * 50)
    print(f"📊 FINAL RESULTS")
    print(f"Tests Run: {tester.tests_run}")
    print(f"Tests Passed: {tester.tests_passed}")
    print(f"Success Rate: {(tester.tests_passed/tester.tests_run)*100:.1f}%")
    
    if tester.tests_passed == tester.tests_run:
        print("🎉 All tests passed!")
        return 0
    else:
        print(f"⚠️  {tester.tests_run - tester.tests_passed} tests failed")
        return 1

if __name__ == "__main__":
    sys.exit(main())